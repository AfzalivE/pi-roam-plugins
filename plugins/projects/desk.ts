// What the server does for projects, beside the hub's own state: makes the coordinator and threads, gives them their
// first input, passes messages on, and stops them. Everything here runs as the server; the hub decided who may ask.
import {
	type Ctx,
	type EpochMs,
	epochNow,
	forbidden,
	invalid,
	isChordError,
	NO_TIME,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	type Source,
	sessionOf,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { InputAuthor, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type HubId,
	Note,
	Project,
	type ProjectSettings,
	type ProjectSummary,
	type Schedule,
	ThreadBrief,
	ThreadNews,
	type ThreadNewsData,
	type ThreadOrder,
	type ThreadRow,
} from "./contract.ts";
import { dropWorkplace, type Host, hostOf, type Keep, makeHome, makeWorkplace } from "./machine.ts";
import { messages } from "./messages.ts";
import { projectsPlugin } from "./plugin.ts";
import { ProjectsStore } from "./store.ts";

export type Root = Ctx<PiRoamPrincipal>;

const PLUGIN: InputAuthor = { kind: "plugin", plugin: projectsPlugin.name, name: "Projects" };

/** What the desk works with, in one server call. */
export type Desk = {
	readonly root: Root;
	readonly things: Reference<typeof Things>;
	readonly store: Reference<typeof ProjectsStore>;
	readonly keep: Keep;
};

export async function deskOf(keep: Keep, root: Root): Promise<Desk> {
	return { root, keep, things: await root.get(Things, {}), store: await root.get(ProjectsStore, {}) };
}

export async function settingsOf({ store, root }: Desk, hub: HubId): Promise<ProjectSettings> {
	const settings = await store.project({ hub }, root);
	if (settings === null) throw forbidden("projects: that project is gone");
	return settings;
}

export const hostFor = ({ things, keep, root }: Desk, settings: ProjectSettings): Promise<Host> =>
	hostOf(settings, things, keep, root);

/** The live name of workspace `workspace`; `undefined`: archived, removed or not there. */
export async function nameOf(workspace: WorkspaceId, root: Root): Promise<string | undefined> {
	let place: Reference<typeof Workspace>;
	try {
		place = await root.get(Workspace, { workspace });
	} catch (error) {
		if (isChordError(error, "forbidden")) return undefined;
		throw error;
	}
	const limited = withCancel(root);
	const timer = setTimeout(() => limited.cancel(new Error("projects: no answer")), 5_000);
	try {
		return (await until(place.info, () => true, limited.context)).name;
	} catch {
		return undefined;
	} finally {
		clearTimeout(timer);
		limited.cancel();
		place.release();
	}
}

/** The model a new session of the project runs on: the project's pick, else what sessions there start with. */
async function modelFor(desk: Desk, settings: ProjectSettings, picked: ModelChoice | null | undefined) {
	const model = picked ?? (await nearestDefaults(settings.workspace, desk.root)).model;
	if (model === null) throw invalid("args", "projects: no model", { message: messages.message("noModel") });
	return model;
}

/** The setups under way, by hub: a person's call and the loop may both want one, and it makes one coordinator. */
const settingUp = new Map<HubId, Promise<unknown>>();

/** Makes the project's folder and coordinator where it has none yet, and answers its settings as they are then. */
export async function setUp(desk: Desk, hub: HubId, by: Source): Promise<ProjectSettings> {
	const before = settingUp.get(hub) ?? Promise.resolve();
	const mine = before.catch(() => {}).then(() => setUpNow(desk, hub, by));
	settingUp.set(hub, mine);
	try {
		return await mine;
	} finally {
		if (settingUp.get(hub) === mine) settingUp.delete(hub);
	}
}

async function setUpNow(desk: Desk, hub: HubId, by: Source): Promise<ProjectSettings> {
	const { store, things, root } = desk;
	let settings = await settingsOf(desk, hub);
	const change = async (fields: Partial<ProjectSettings>) => {
		await store.setProject({ hub, change: fields }, root);
		settings = { ...settings, ...fields };
	};
	if (settings.home === "") {
		await change({ home: await makeHome(await hostFor(desk, settings), settings.name, settings.workspace, root) });
	}
	if (settings.coordinator === "") {
		const { workspace } = await makeWorkspace(
			things,
			SessionWorkspace,
			{
				workspace: settings.workspace,
				name: "Coordinator",
				input: {
					model: settings.coordinatorModel ?? (await nearestDefaults(settings.workspace, root)).model,
					location: at(settings, `${settings.home}/files`),
				},
				by,
			},
			root,
		);
		await change({ coordinator: workspace });
	}
	return settings;
}

const at = (settings: ProjectSettings, folder: string) =>
	({ kind: "folder", location: { machine: settings.machine as MachineId, folder } }) as const;

/** Starts a thread; its session's id once its first input is placed. */
export async function startThread(
	desk: Desk,
	hub: HubId,
	order: ThreadOrder,
	{ by, schedule = "" }: { readonly by: Source; readonly schedule?: string },
): Promise<SessionId> {
	const { things, store, root } = desk;
	const settings = await setUp(desk, hub, by);
	refusePaused(settings);
	const model = await modelFor(desk, settings, order.model ?? settings.threadModel);
	const place = await makeWorkplace(await hostFor(desk, settings), settings, order.title, uuidv7().slice(-6), root);
	const { workspace } = await makeWorkspace(
		things,
		SessionWorkspace,
		{ workspace: settings.workspace, name: order.title, input: { model, location: at(settings, place.folder) }, by },
		root,
	);
	const session = sessionOf(workspace);
	const now = epochNow();
	await store.putThread(
		{
			hub,
			thread: { ...newThread(session, now), branch: place.branch, schedule },
			work: { ...NEW_WORK, folder: place.folder },
		},
		root,
	);
	const task = [order.task.trim(), place.notes === "" ? "" : `Where you work:\n${place.notes}`].filter(Boolean);
	await (await root.get(SessionControl, { session })).send(
		{
			text: task.join("\n\n"),
			author: PLUGIN,
			entry: { kind: ThreadBrief.kind, data: { title: order.title, task: order.task } },
			requestId: "brief",
		},
		root,
	);
	return session;
}

const NEW_WORK = {
	folder: "",
	reportedAt: NO_TIME,
	failedHead: "",
	comments: "",
	watches: true,
	retryAt: NO_TIME,
	request: "",
	askedAt: NO_TIME,
	failedAt: NO_TIME,
};

/** A thread as it starts, also a session moved into the project. */
export function newThread(session: SessionId, now: EpochMs): ThreadRow {
	return {
		session,
		status: "",
		steps: [],
		question: "",
		resolved: false,
		pinned: false,
		unread: false,
		remindAt: NO_TIME,
		branch: "",
		pull: null,
		schedule: "",
		files: [],
		tokens: null,
		startedAt: now,
	};
}

/** Takes in a session that came into the project another way (moved, or made there by hand). */
export async function adopt({ store, root }: Desk, hub: HubId, session: SessionId): Promise<void> {
	const now = epochNow();
	// What it said before it came is no news.
	await store.putThread({ hub, thread: newThread(session, now), work: { ...NEW_WORK, reportedAt: now } }, root);
}

export function refusePaused({ paused }: ProjectSettings): void {
	if (paused) throw invalid("args", "projects: paused", { message: messages.message("paused") });
}

/** Tells thread `session` something by `author`; a person's or the coordinator's word opens a resolved one again. */
export async function tell(
	desk: Desk,
	session: SessionId,
	input: {
		readonly text: string;
		readonly title: string;
		readonly requestId?: string;
		readonly author?: InputAuthor;
		readonly steer?: boolean;
	},
): Promise<void> {
	await (await desk.root.get(SessionControl, { session })).send(
		{
			text: input.text,
			author: input.author ?? PLUGIN,
			entry: { kind: Note.kind, data: { title: input.title, text: input.text } },
			requestId: input.requestId ?? uuidv7(),
			whenBusy: input.steer === true ? "steer" : "followUp",
		},
		desk.root,
	);
	await desk.store.setThread({ session, thread: { resolved: false }, work: {} }, desk.root);
}

/** Puts a thread's news in front of the coordinator. */
export async function report(
	desk: Desk,
	settings: ProjectSettings,
	news: ThreadNewsData,
	requestId: string,
): Promise<void> {
	if (settings.coordinator === "") return;
	const head = {
		done: "finished a turn",
		failed: "stopped with an error",
		asks: "asked the user a question (they see it here too and answer it there)",
		started: "was started by the user from your suggestions",
		checks: "has failing checks on its pull request, and was told",
		review: "got review comments on its pull request, and was told",
		merged: "had its pull request merged, and is resolved",
	}[news.outcome];
	const files = news.files.length === 0 ? "" : `\nFiles delivered: ${news.files.join(", ")}`;
	const session = settings.coordinator as SessionId;
	await (await desk.root.get(SessionControl, { session })).send(
		{
			text: `Thread "${news.title}" (session ${news.session}) ${head}.${files}\n\n${news.text}`.trim(),
			author: PLUGIN,
			entry: { kind: ThreadNews.kind, data: news },
			requestId,
			whenBusy: "followUp",
		},
		desk.root,
	);
}

/**
 * Tells the coordinator of session `session`'s work, to go on with it here: its newest answers and where it worked. The
 * session itself stays as it is.
 */
export async function bringIn(desk: Desk, settings: ProjectSettings, session: SessionId): Promise<void> {
	const { root } = desk;
	const name = (await nameOf(session, root)) ?? "a session";
	const { answers } = await (await root.get(SessionControl, { session })).answer({ entries: 100 }, root);
	const said = answers.map(({ text }) => text).join("\n\n---\n\n");
	await tell(desk, settings.coordinator as SessionId, {
		title: `Continue "${name}"`,
		text:
			`The user wants this project to go on with the work of their session "${name}" (${session}). The session itself ` +
			"stays where it is. Work out where it stands, then recommend a setup (repositories, instructions) with " +
			"recommend_setup and the next steps with suggest_threads.\n\nIts answers, oldest first, the newest " +
			`${SAID_MAX} characters:\n\n${said.slice(-SAID_MAX) || "It has given none yet."}`,
	});
}
const SAID_MAX = 40_000;

/** Stops whatever runs in `sessions`; one that is gone is no failure. */
export async function stopAll(sessions: readonly string[], root: Root): Promise<void> {
	await Promise.allSettled(
		sessions.map(async (session) =>
			(await root.get(SessionControl, { session: session as SessionId })).stop({}, root),
		),
	);
}

/** A schedule's run: a thread of its own. */
export async function runSchedule(desk: Desk, hub: HubId, schedule: Schedule): Promise<void> {
	await startThread(
		desk,
		hub,
		{
			title: schedule.name,
			task: `This is a scheduled run of "${schedule.name}". Nobody may be watching: do the work without asking where you can.\n\n${schedule.task}`,
		},
		{ by: await ownerOf(desk), schedule: schedule.id },
	);
}

/** Whom server-made sessions are for: the Pi's owner. */
export async function ownerOf({ things, root }: Desk): Promise<Source> {
	return { kind: "person", person: await things.owner({}, root) };
}

/** Clears away a thread whose session was deleted. */
export async function forgetThread(desk: Desk, session: SessionId): Promise<void> {
	const { store, root } = desk;
	const kept = await store.thread({ session }, root);
	if (kept === null) return;
	await store.forgetThread({ session }, root);
	const settings = await store.project({ hub: kept.hub }, root);
	if (settings !== null && kept.work.folder !== "")
		await dropWorkplace(await hostFor(desk, settings), settings, kept.work.folder, root).catch(() => {});
}

/** Publishes what lists show of a project, where it changed; `counts` left out: only its settings may have. */
export async function publish(
	{ things, root }: Desk,
	settings: ProjectSettings,
	counts?: Pick<ProjectSummary, "waiting" | "unread" | "working" | "told">,
	touchedAt?: EpochMs,
): Promise<void> {
	const { workspace, icon, color, pinned, paused, notify } = settings;
	const [now] = await things.factsOf({ rows: [workspace] }, root);
	const before = now?.summary as ProjectSummary | null | undefined;
	const summary: ProjectSummary = {
		icon,
		color,
		pinned,
		paused,
		notify,
		waiting: counts?.waiting ?? before?.waiting ?? 0,
		unread: counts?.unread ?? before?.unread ?? 0,
		working: counts?.working ?? before?.working ?? 0,
		told: counts?.told ?? before?.told ?? 0,
	};
	const same =
		before != null && (Object.keys(summary) as (keyof ProjectSummary)[]).every((key) => summary[key] === before[key]);
	const later = touchedAt !== undefined && touchedAt > (now?.touchedAt ?? 0);
	if (same && !later) return;
	const attention = summary.waiting > 0 ? "needs-you" : summary.working > 0 ? "working" : "none";
	await setRowFacts(things, Project, { row: workspace, summary, attention, ...(later ? { touchedAt } : {}) }, root);
}
