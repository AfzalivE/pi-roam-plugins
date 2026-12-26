// The server's one live loop for projects: it follows every project's sessions and tells each coordinator what came of
// its threads, starts what is due on a schedule, looks at threads' pull requests, and tidies up. What it told is stored
// with the thread, so a restart goes on where it was.
import { createHash } from "node:crypto";
import {
	type Context,
	contribute,
	type EpochMs,
	epochNow,
	epochPlus,
	type FacetHost,
	NO_TIME,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type Reference,
	type RequestId,
	reportError,
	SelectionList,
	type SelectionRow,
	type SessionId,
	sessionOf,
	sleep,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { SessionControl, type SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type HubId, Project, type ProjectSettings, type Schedule, type ThreadRow } from "./contract.ts";
import { nextRun, parseCron } from "./cron.ts";
import {
	adopt,
	type Desk,
	deskOf,
	forgetThread,
	hostFor,
	nameOf,
	ownerOf,
	publish,
	type Root,
	report,
	runSchedule,
	setUp,
	tell,
} from "./desk.ts";
import { lookAtPull } from "./machine.ts";
import { projectsPlugin } from "./plugin.ts";
import { groupOf, resolvesItself } from "./state.ts";
import type { ThreadWork } from "./store.ts";

/** Every project and session, in id order; the loop picks a project's own by their parent. */
export const Everything = projectsPlugin.selection("everything", {
	kinds: [Project, SessionWorkspace],
	depth: "everything",
	sort: [],
});

const TICK_MS = 2_000;
const PULLS_MS = 90_000;
const RETRY_MS = 20 * 60_000;

/** Starts work of its own, apart from the pass that found it due. */
type Spawn = (work: (desk: Desk) => Promise<void>) => void;

export function serveWatch(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, projectsPlugin.id("watch"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const keep = self.registry(MachineConnections);
		/** Runs `look` every `every` ms until `ctx` ends; one that fails is reported and tried again. */
		const loop = async (every: number, look: (desk: Desk, spawn: Spawn) => Promise<void>, ctx: Context) => {
			const run = (work: (desk: Desk) => Promise<void>) =>
				runtime.value.host
					.root(async (root) => work(await deskOf(keep, root)), ctx)
					.catch((error: unknown) => {
						if (!ctx.abortSignal?.aborted) reportError("projects: work in the background failed", error, ctx);
					});
			while (!ctx.abortSignal?.aborted) {
				await run((desk) => look(desk, (work) => void run(work)));
				await sleep(every, ctx).catch(() => {});
			}
		};
		// Two loops: `gh` may take its time, and nobody's news waits for it.
		self.onLive((ctx) => loop(TICK_MS, lookAtSessions, ctx));
		self.onLive((ctx) => loop(PULLS_MS, lookAtPulls, ctx));
	});
}

type Session = {
	readonly session: SessionId;
	readonly name: string;
	readonly summary: SessionSummary | null;
	readonly touchedAt: EpochMs;
};

/** One look at every project's sessions and schedules. */
async function lookAtSessions(desk: Desk, spawn: Spawn): Promise<void> {
	const { store, root } = desk;
	const projects = (await store.projects.all.page({}, 1_000, root)).items;
	if (projects.length === 0) return;
	const rows = await everything(root);
	for (const { hub, settings } of projects) {
		// Archived: it isn't among the live rows, and nothing in it runs.
		const live = rows.find((row) => row.row === settings.workspace);
		if (live === undefined) continue;
		const sessions = rows
			.filter((row) => row.parent === settings.workspace && row.kind === SessionWorkspace.name)
			.map((row) => ({
				session: sessionOf(row.row as WorkspaceId),
				name: row.name,
				summary: row.summary as SessionSummary | null,
				touchedAt: row.touchedAt,
			}));
		try {
			await project(desk, hub, settings, live.name, sessions, spawn);
		} catch (error) {
			if (root.abortSignal?.aborted) throw error;
			reportError(`projects: ${live.name} could not be looked after`, error, root);
		}
	}
}

async function everything(root: Root): Promise<readonly SelectionRow[]> {
	const list: Reference<typeof SelectionList> = await root.get(SelectionList, {
		screen: projectsPlugin.id("watch"),
		selection: Everything.name,
		workspace: PI_WORKSPACE,
	});
	const followed = await list.list.watch(root);
	followed.start(async () => {});
	try {
		while (followed.value.moreAfter) {
			const before = followed.value.rows.length;
			await list.more(root);
			if (followed.value.rows.length === before) break;
		}
		return followed.value.rows;
	} finally {
		await followed.stop();
		list.release();
	}
}

async function project(
	desk: Desk,
	hub: HubId,
	stored: ProjectSettings,
	name: string,
	sessions: readonly Session[],
	spawn: Spawn,
): Promise<void> {
	const { store, root } = desk;
	let settings = stored;
	if (name !== settings.name) {
		await store.setProject({ hub, change: { name } }, root);
		settings = { ...settings, name };
	}
	// A project just made, or one whose coordinator was deleted.
	const coordinatorGone = settings.coordinator !== "" && !(await exists(desk, settings.coordinator as SessionId));
	if (coordinatorGone) await store.setProject({ hub, change: { coordinator: "" } }, root);
	if (settings.coordinator === "" || coordinatorGone) settings = await setUp(desk, hub, await ownerOf(desk));

	const threads = new Map(
		(await store.threads.of.page({ hub }, 1_000, root)).items.map((kept) => [kept.thread.session, kept]),
	);
	for (const one of sessions) {
		if (one.session === settings.coordinator) continue;
		const kept = threads.get(one.session);
		if (kept === undefined) await adopt(desk, hub, one.session);
		else {
			await follow(desk, settings, one, kept.thread, kept.work, spawn);
			threads.delete(one.session);
		}
	}
	for (const session of threads.keys()) if (!(await exists(desk, session))) await forgetThread(desk, session);
	if (!settings.paused) await schedules(desk, hub, spawn);

	let waiting = 0;
	let unread = 0;
	let working = 0;
	let touchedAt = settings.madeAt;
	const runs = new Map(sessions.map((one) => [one.session, one]));
	for (const { thread } of (await store.threads.of.page({ hub }, 1_000, root)).items) {
		const run = runs.get(thread.session)?.summary?.run ?? "idle";
		const due = thread.remindAt !== NO_TIME && thread.remindAt <= Date.now();
		const group = groupOf({
			run,
			resolved: thread.resolved,
			waiting: thread.question !== "" || due,
			pull: thread.pull,
		});
		if (group === "waiting") waiting++;
		if (group === "working") working++;
		if (thread.unread && group !== "resolved") unread++;
	}
	const told = runs.get(settings.coordinator as SessionId)?.summary?.answeredAt ?? 0;
	for (const { touchedAt: at } of sessions) if (at > touchedAt) touchedAt = at;
	await publish(desk, settings, { waiting, unread, working, told }, touchedAt);
}

/** Whether session `session` is there, archived or not. */
async function exists({ things, root }: Desk, session: SessionId): Promise<boolean> {
	return (await things.archivedOf({ workspaces: [session] }, root)).length > 0;
}

/** Tells the coordinator a thread's news and keeps its row in step. */
async function follow(
	desk: Desk,
	settings: ProjectSettings,
	{ session, name, summary }: Session,
	thread: ThreadRow,
	work: ThreadWork,
	spawn: Spawn,
): Promise<void> {
	const { store, root } = desk;
	const change = (fields: Partial<ThreadRow>, kept: Partial<ThreadWork> = {}) =>
		store.setThread({ session, thread: fields, work: kept }, root);
	const run = summary?.run ?? "idle";
	if (run === "busy") {
		// It goes on: what it asked is answered.
		if (thread.question !== "" || thread.resolved || work.failedAt !== NO_TIME)
			await change({ question: "", resolved: false }, { failedAt: NO_TIME, retryAt: NO_TIME });
		return;
	}
	const answeredAt = summary?.answeredAt ?? NO_TIME;
	if (thread.question !== "") {
		// Answered, or the thread went on after the turn it asked in: also when both fit between two looks.
		const wentOn = work.reportedAt > work.askedAt && answeredAt > work.reportedAt;
		if (wentOn || (await settled(work.request as RequestId, root))) {
			await change({ question: "" });
			return;
		}
	}
	if (run !== "failed" && answeredAt > work.reportedAt) {
		const { answers } = await (await root.get(SessionControl, { session })).answer({ entries: 20 }, root);
		// Marked first: told twice costs a turn, and the request id places it once anyway.
		await change({ unread: true }, { reportedAt: answeredAt });
		// Its question was told as it was asked.
		if (thread.question === "")
			await report(
				desk,
				settings,
				{ session, title: name, outcome: "done", text: answers.at(-1)?.text ?? "", files: thread.files },
				`done:${session}:${answeredAt}`,
			);
		// It may just have opened its pull request, or pushed to it.
		if (thread.branch !== "") spawn((own) => followPull(own, settings, session, name));
		return;
	}
	const now = epochNow();
	if (run === "failed" && work.failedAt === NO_TIME) {
		const limited = LIMIT.test(summary?.reason ?? "");
		await change(
			{ unread: true },
			{ failedAt: now, retryAt: limited && settings.continues ? epochPlus(now, RETRY_MS) : NO_TIME },
		);
		if (!limited)
			await report(
				desk,
				settings,
				{ session, title: name, outcome: "failed", text: summary?.reason ?? "", files: [] },
				`failed:${session}:${now}`,
			);
		return;
	}
	if (settings.paused) return;
	if (work.retryAt !== NO_TIME && work.retryAt <= now) {
		await change({}, { retryAt: epochPlus(now, RETRY_MS), failedAt: NO_TIME });
		await tell(desk, session, { title: "Continue", text: "A usage limit stopped you. Go on where you were." });
		return;
	}
	const facts = { run, resolved: thread.resolved, waiting: thread.question !== "", pull: thread.pull };
	if (!thread.pinned && resolvesItself(facts, Math.max(answeredAt, thread.startedAt), now))
		await change({ resolved: true });
}

/** Whether request `request` is no longer open. */
async function settled(request: RequestId, root: Root): Promise<boolean> {
	const held = await root.get(RequestOutcomeOf, { request });
	try {
		return (await until(held.outcome, () => true, root)).kind !== "open";
	} finally {
		held.release();
	}
}

/** A run's failure that passes by itself once a usage limit resets. */
const LIMIT = /rate.?limit|usage.?limit|quota|overloaded|too many requests|\b429\b/i;

/** One look at every live thread's pull request. */
async function lookAtPulls(desk: Desk): Promise<void> {
	const { store, root } = desk;
	for (const { hub, settings } of (await store.projects.all.page({}, 1_000, root)).items) {
		if (settings.paused || (await nameOf(settings.workspace, root)) === undefined) continue;
		for (const { thread } of (await store.threads.of.page({ hub }, 1_000, root)).items) {
			if (thread.branch === "" || thread.resolved) continue;
			const name = await nameOf(thread.session, root);
			if (name !== undefined) await followPull(desk, settings, thread.session, name);
		}
	}
}

async function followPull(desk: Desk, settings: ProjectSettings, session: SessionId, name: string): Promise<void> {
	const { store, root } = desk;
	const kept = await store.thread({ session }, root);
	if (kept === null) return;
	const { thread, work } = kept;
	const look = await lookAtPull(await hostFor(desk, settings), work.folder, root).catch(() => null);
	if (look === null) return;
	const { pull, head, comments, said } = look;
	const merged = pull.state === "merged" && thread.pull?.state !== "merged";
	const failing = work.watches && pull.state === "open" && pull.checks === "failed" && work.failedHead !== head;
	const commented = work.watches && pull.state === "open" && comments !== "" && comments !== work.comments;
	await store.setThread(
		{
			session,
			thread: { pull, ...(merged ? { resolved: true } : {}) },
			work: { comments, ...(failing ? { failedHead: head } : {}) },
		},
		root,
	);
	const news = { session, title: name, files: [] };
	// A request id is short: every comment's id counts in it.
	const seen = createHash("sha256").update(comments).digest("hex");
	const link = `[#${pull.number} ${pull.title}](${pull.url})`;
	if (merged)
		await report(desk, settings, { ...news, outcome: "merged", text: link }, `merged:${session}:${pull.number}`);
	if (failing) {
		await tell(desk, session, {
			title: "Checks failed",
			text: `Checks failed on your pull request ${pull.url} at ${head}. Look at them with \`gh pr checks\`, fix the cause and push.`,
			requestId: `checks:${session}:${head}`,
		});
		await report(desk, settings, { ...news, outcome: "checks", text: link }, `checks-told:${session}:${head}`);
	}
	if (commented) {
		await tell(desk, session, {
			title: "Review comments",
			text: `Reviewers wrote on your pull request ${pull.url}. The newest, quoted from GitHub:\n\n${said}\n\nAddress what asks for a change, push, and reply on the pull request only if asked to.`,
			requestId: `review:${session}:${seen}`,
		});
		await report(desk, settings, { ...news, outcome: "review", text: link }, `review-told:${session}:${seen}`);
	}
}

/** Starts what is due; a run missed while Pi was off runs once. */
async function schedules(desk: Desk, hub: HubId, spawn: Spawn): Promise<void> {
	const { store, root } = desk;
	const now = epochNow();
	for (const schedule of (await store.schedules.of.page({ hub }, 1_000, root)).items) {
		if (!schedule.on || schedule.nextAt > now) continue;
		const cron = parseCron(schedule.cron);
		const next = cron === undefined ? undefined : nextRun(cron, schedule.zone, now);
		// Moved on first: a run that fails to start is reported, never tried every tick.
		const moved: Schedule = {
			...schedule,
			lastAt: now,
			runs: schedule.runs + 1,
			...(next === undefined ? { on: false } : { nextAt: next as Schedule["nextAt"] }),
		};
		await store.putSchedule({ hub, schedule: moved }, root);
		spawn((own) => runSchedule(own, hub, schedule));
	}
}
