// The hub on the server: what everyone in a project sees, what people change, and what its agents may do. The caller is
// always the principal's (`caller`), so a thread can't pass for the coordinator.
import {
	arr,
	type Caller,
	type Ctx,
	callerKeyOf,
	epochNow,
	type FacetHost,
	forbidden,
	idOf,
	invalid,
	method,
	NO_TIME,
	obj,
	type PiRoamPrincipal,
	type SessionId,
	type Source,
	str,
	ThingsList,
	until,
	uuidv7,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	callerOf,
	OneThing,
	ServerRuntime,
	SessionAccess,
	Things,
	thingServer,
	workspaceServer,
} from "@earendil-works/pi-roam/v1/server";
import { checkMachine, MachineConnections, machineAnswer } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentKind, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { briefOf } from "./brief.ts";
import {
	FILE_MAX,
	HubKind,
	Project,
	type ProjectSettings,
	ProjectsApp,
	type Schedule,
	type SettingsChange,
} from "./contract.ts";
import { isZone, nextRun, parseCron } from "./cron.ts";
import {
	bringIn,
	type Desk,
	deskOf,
	hostFor,
	nameOf,
	ownerOf,
	publish,
	type Root,
	refusePaused,
	report,
	runSchedule,
	settingsOf,
	setUp,
	startThread,
	stopAll,
	tell,
} from "./desk.ts";
import { lookOf } from "./look.ts";
import { existingInside, failed, hostOf, insideFiles, listFiles, realFolder } from "./machine.ts";
import { messages } from "./messages.ts";
import { projectsPlugin } from "./plugin.ts";
import { ProjectsStore } from "./store.ts";

/** Where folders really are on a machine: an object, as only one may read the registry of machines. */
const FolderCheck = projectsPlugin.local("folder-check", {
	version: 1,
	params: {},
	members: {
		check: method(obj({ workspace: WorkspaceId, machine: str(), folders: arr(str()) }), arr(str())),
	},
});

export function serveHub(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(FolderCheck, (_params, self) => {
		const keep = self.registry(MachineConnections);
		return {
			check: async ({ workspace, machine, folders }, ctx) => {
				if (folders.length === 0) return [];
				const on = await hostOf({ workspace, machine }, await ctx.get(Things, {}), keep, ctx);
				const real = [];
				for (const folder of folders) real.push(await realFolder(on, folder, ctx));
				return [...new Set(real)];
			},
		};
	});
	workspaceServer(host, Project, {
		making: async ({ parent, name, input, by }, ctx) => {
			// Checked in the parent: the hub, made in this commit, can't reach a machine from the project yet.
			const machine = input.machine ?? (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
			if (machine === "") throw invalid("args", "projects: no machine", { message: messages.message("noMachine") });
			const caller = callerOf(by);
			// Threads run commands there: whoever makes a project must have the machine themselves.
			if (caller.kind !== "server") await mustUse(machine, parent, caller, ctx);
			const folders = await (await ctx.get(FolderCheck, {})).check(
				{ workspace: parent, machine, folders: input.folders ?? [] },
				ctx,
			);
			const hub = { ...lookOf(name), ...input, name, folders, machine: machine as MachineId };
			return {
				opensWith: { kind: "app", app: ProjectsApp },
				things: [{ kind: HubKind, name: "Project", input: hub, fixed: true }],
			};
		},
	});

	thingServer(host, HubKind, {
		making: async ({ thing, workspace, input }, ctx) => {
			const settings: ProjectSettings = {
				workspace,
				name: input.name,
				goal: input.goal ?? "",
				instructions: "",
				icon: input.icon ?? "project",
				color: input.color ?? "none",
				machine: input.machine ?? "",
				folders: input.folders ?? [],
				setup: "",
				home: "",
				coordinator: "",
				coordinatorModel: input.model ?? null,
				threadModel: input.model ?? null,
				paused: false,
				pinned: true,
				notify: "coordinator",
				continues: true,
				open: false,
				messages: true,
				pinnedFiles: [],
				view: "",
				coordinatorTokens: null,
				madeAt: epochNow(),
			};
			await (await ctx.get(ProjectsStore, {})).putProject({ hub: thing, settings }, ctx);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(ProjectsStore, {})).clear({ hub: thing }, ctx);
		},
		implement: ({ thing: hub, caller, self }) => {
			const store = self.get(ProjectsStore, {});
			const keep = self.registry(MachineConnections);
			const runtime = self.registry(ServerRuntime);
			/** Runs `act` as the server, on a desk of its own. */
			const serve = <T>(act: (desk: Desk) => Promise<T>, ctx: Ctx<PiRoamPrincipal>): Promise<T> =>
				runtime.value.host.root(async (root) => act(await deskOf(keep, root)), ctx);
			const row = self.liveQuery(store.projects.one, { hub }, { first: 1 });
			const settings = self.derive([row], ([{ rows }]) => rows[0]?.settings ?? GONE);
			const memory = () => self.liveQuery(store.memory.of, { hub }, { first: 500 });
			const roleOf = (now: ProjectSettings) =>
				caller.kind !== "agent" ? "none" : now.coordinator === caller.session ? "coordinator" : "thread";
			/** The calling agents' session, refused for anyone else. */
			const mine = (): SessionId => {
				if (caller.kind !== "agent") throw forbidden("projects: only the project's agents do this");
				return caller.session;
			};
			const coordinatorOnly = (now: ProjectSettings) => {
				if (caller.kind === "agent" && now.coordinator !== caller.session)
					throw forbidden("projects: only the project's coordinator does this; say what you need in your answer");
			};
			/** Refuses a session that is no thread of this project. */
			const threadHere = async (session: SessionId, { store: rows, root }: Desk) => {
				const kept = await rows.thread({ session }, root);
				if (kept?.hub !== hub)
					throw forbidden("projects: no such thread here (list_threads names them)", {
						message: messages.message("notHere"),
					});
				return kept;
			};
			const by = async (desk: Desk): Promise<Source> =>
				caller.kind === "person" ? { kind: "person", person: caller.person } : ownerOf(desk);
			const changeSchedule = async (desk: Desk, id: string, change: (now: Schedule) => Schedule) => {
				const now = (await desk.store.schedules.of.page({ hub }, MOST, desk.root)).items.find(
					(one) => one.id === id,
				);
				if (now === undefined) throw invalid("args", "projects: no such schedule");
				await desk.store.putSchedule({ hub, schedule: change(now) }, desk.root);
			};
			return {
				settings: () => settings,
				threads: () =>
					self.derive([self.liveQuery(store.threads.of, { hub }, { first: 1_000 })], ([{ rows }]) =>
						rows.map(({ thread }) => thread),
					),
				schedules: () =>
					self.derive([self.liveQuery(store.schedules.of, { hub }, { first: 200 })], ([{ rows }]) => [...rows]),
				memory: () => self.derive([memory()], ([{ rows }]) => [...rows]),
				role: () => self.derive([settings], ([now]) => roleOf(now)),
				brief: () =>
					self.derive([settings, memory()], ([now, { rows }]) => {
						const role = roleOf(now);
						return role === "none" ? "" : briefOf(role, now, rows);
					}),

				set: (change, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						coordinatorOnly(now);
						const fields = caller.kind === "agent" ? agentsPart(change) : change;
						await desk.store.setProject({ hub, change: fields }, desk.root);
						await publish(desk, { ...now, ...fields } as ProjectSettings);
						if (fields.coordinatorModel && now.coordinator !== "")
							await setModel(now.coordinator as SessionId, fields.coordinatorModel, desk.root);
						// Turned off, what was allowed for good is asked again.
						if (fields.messages === false) await desk.store.disallow({ hub }, desk.root);
						return null;
					}, ctx),
				addFolder: ({ folder }, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						await mustUse(now.machine, now.workspace, caller, desk.root);
						const real = await realFolder(await hostFor(desk, now), folder, desk.root);
						if (!now.folders.includes(real))
							await desk.store.setProject({ hub, change: { folders: [...now.folders, real] } }, desk.root);
						return null;
					}, ctx),
				removeFolder: ({ folder }, ctx) =>
					serve(async (desk) => {
						const { folders } = await settingsOf(desk, hub);
						await desk.store.setProject(
							{ hub, change: { folders: folders.filter((one) => one !== folder) } },
							desk.root,
						);
						return null;
					}, ctx),
				setSetup: ({ setup }, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						await mustUse(now.machine, now.workspace, caller, desk.root);
						await desk.store.setProject({ hub, change: { setup } }, desk.root);
						return null;
					}, ctx),
				pause: ({ paused }, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						await desk.store.setProject({ hub, change: { paused } }, desk.root);
						await publish(desk, { ...now, paused });
						if (paused) {
							const threads = (await desk.store.threads.of.page({ hub }, MOST, desk.root)).items;
							await stopAll(
								[now.coordinator, ...threads.map(({ thread }) => thread.session)].filter(Boolean),
								desk.root,
							);
						}
						return null;
					}, ctx),
				restart: (ctx) =>
					serve(async (desk) => {
						const { coordinator } = await setUp(desk, hub, await by(desk));
						await stopAll([coordinator], desk.root);
						return null;
					}, ctx),

				kickOff: (ctx) =>
					serve(async (desk) => {
						const now = await setUp(desk, hub, await by(desk));
						refusePaused(now);
						await tell(desk, now.coordinator as SessionId, {
							title: "New project",
							text:
								"This project was just made. Start one thread that explores its repositories and proposes next steps " +
								"toward the goal, and recommend a setup if you see one worth having. Greet the user in a sentence.",
							requestId: `kick-off:${hub}`,
						});
						return null;
					}, ctx),
				bringIn: ({ session }, ctx) =>
					serve(async (desk) => {
						// What the caller may read themselves, read by their own access.
						const access = await desk.root.get(SessionAccess, { session, callerKey: callerKeyOf(caller) });
						const answer = await until(access.answer, () => true, desk.root);
						if (answer === null || !answer.ticks.includes("read"))
							throw forbidden("projects: that session isn't yours to read", {
								message: messages.message("mayNot"),
							});
						const now = await setUp(desk, hub, await by(desk));
						refusePaused(now);
						await bringIn(desk, now, session);
						return null;
					}, ctx),

				start: (order, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						coordinatorOnly(now);
						const session = await startThread(desk, hub, order, { by: await by(desk) });
						// The coordinator knows of what it started itself.
						if (caller.kind === "person")
							await report(
								desk,
								await settingsOf(desk, hub),
								{ session, title: order.title, outcome: "started", text: "", files: [] },
								`started:${session}`,
							);
						return { session };
					}, ctx),
				mark: ({ sessions, ...fields }, ctx) =>
					serve(async (desk) => {
						for (const session of sessions) {
							await threadHere(session, desk);
							await desk.store.setThread(
								{
									session,
									thread: { ...fields, ...(fields.resolved ? { question: "", remindAt: NO_TIME } : {}) },
									work: {},
								},
								desk.root,
							);
						}
						return null;
					}, ctx),
				stopThread: ({ session }, ctx) =>
					serve(async (desk) => {
						await threadHere(session, desk);
						await stopAll([session], desk.root);
						return null;
					}, ctx),
				addSchedule: (draft, ctx) =>
					serve(async (desk) => {
						coordinatorOnly(await settingsOf(desk, hub));
						const id = uuidv7();
						await desk.store.putSchedule(
							{ hub, schedule: timed({ ...draft, id, on: true, lastAt: NO_TIME, runs: 0 }) },
							desk.root,
						);
						return { schedule: id };
					}, ctx),
				changeSchedule: ({ schedule, ...fields }, ctx) =>
					serve(async (desk) => {
						coordinatorOnly(await settingsOf(desk, hub));
						await changeSchedule(desk, schedule, (now) => timed({ ...now, ...fields }));
						return null;
					}, ctx),
				removeSchedule: ({ schedule }, ctx) =>
					serve(async (desk) => {
						coordinatorOnly(await settingsOf(desk, hub));
						await desk.store.dropSchedule({ hub, id: schedule }, desk.root);
						return null;
					}, ctx),
				runSchedule: ({ schedule }, ctx) =>
					serve(async (desk) => {
						const one = (await desk.store.schedules.of.page({ hub }, MOST, desk.root)).items.find(
							({ id }) => id === schedule,
						);
						if (one === undefined) throw invalid("args", "projects: no such schedule");
						await runSchedule(desk, hub, one);
						await changeSchedule(desk, schedule, (now) => ({ ...now, lastAt: epochNow(), runs: now.runs + 1 }));
						return null;
					}, ctx),

				writeMemory: async ({ name, text }, ctx) => {
					await store.putMemory({ hub, name, text, at: epochNow() }, ctx);
					return null;
				},
				addMemory: async ({ name, note }, ctx) => {
					await store.addMemory({ hub, name, note: note.replace(/\s*\n\s*/g, " ").trim(), at: epochNow() }, ctx);
					return null;
				},
				removeMemory: async ({ name }, ctx) => {
					await store.dropMemory({ hub, name }, ctx);
					return null;
				},

				files: (_args, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						return now.home === "" ? [] : listFiles(await hostFor(desk, now), now, desk.root);
					}, ctx),
				readFile: ({ path }, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						const machine = await hostFor(desk, now);
						const real = await existingInside(machine, now, path, desk.root);
						const info = await machine.env.fileInfo(real, desk.root);
						if (info.ok && info.value.size > FILE_MAX) throw tooBig();
						const read = await machine.env.readBinaryFile(real, desk.root);
						if (!read.ok) throw failed(read.error.message);
						return read.value;
					}, ctx),
				putFile: ({ path, data }, ctx) =>
					serve(async (desk) => {
						if (data.byteLength > FILE_MAX) throw tooBig();
						const now = await setUp(desk, hub, await by(desk));
						refusePaused(now);
						const { env } = await hostFor(desk, now);
						const full = insideFiles(now, path);
						const made = await env.createDir(
							full.slice(0, full.lastIndexOf("/")),
							{ recursive: true },
							desk.root,
						);
						const written = made.ok ? await env.writeFile(full, data, desk.root) : made;
						if (!written.ok) throw failed(written.error.message);
						return null;
					}, ctx),
				makeFolder: ({ path }, ctx) =>
					serve(async (desk) => {
						const now = await setUp(desk, hub, await by(desk));
						const made = await (await hostFor(desk, now)).env.createDir(
							insideFiles(now, path),
							{ recursive: true },
							desk.root,
						);
						if (!made.ok) throw failed(made.error.message);
						return null;
					}, ctx),
				removeFile: ({ path }, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						refusePaused(now);
						const gone = await (await hostFor(desk, now)).env.remove(
							insideFiles(now, path),
							{ recursive: true },
							desk.root,
						);
						if (!gone.ok) throw failed(gone.error.message);
						return null;
					}, ctx),

				say: ({ session, message }, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						coordinatorOnly(now);
						refusePaused(now);
						await threadHere(session, desk);
						await tell(desk, session, { text: message, title: "From the coordinator", steer: true });
						return null;
					}, ctx),
				answers: ({ session, entries }, ctx) =>
					serve(async (desk) => {
						await threadHere(session, desk);
						const control = await desk.root.get(SessionControl, { session });
						const { state, answers } = await control.answer({ entries: entries ?? 20 }, desk.root);
						return { working: state === "working", answers: answers.map(({ text, at }) => ({ text, at })) };
					}, ctx),
				stop: ({ session }, ctx) =>
					serve(async (desk) => {
						coordinatorOnly(await settingsOf(desk, hub));
						await threadHere(session, desk);
						return (await desk.root.get(SessionControl, { session })).stop({}, desk.root);
					}, ctx),
				progress: async (fields, ctx) => {
					await store.setThread({ session: mine(), thread: fields, work: {} }, ctx);
					return null;
				},
				asked: ({ question, request }, ctx) =>
					serve(async (desk) => {
						const session = mine();
						await desk.store.setThread(
							{ session, thread: { question, unread: true }, work: { request, askedAt: epochNow() } },
							desk.root,
						);
						const now = await settingsOf(desk, hub);
						if (now.coordinator !== session)
							await report(
								desk,
								now,
								{
									session,
									title: (await nameOf(session, desk.root)) ?? "",
									outcome: "asks",
									text: question,
									files: [],
								},
								`asks:${request}`,
							);
						return null;
					}, ctx),
				spent: async ({ tokens }, ctx) => {
					const session = mine();
					const now = await store.project({ hub }, ctx);
					if (now?.coordinator === session)
						await store.setProject({ hub, change: { coordinatorTokens: tokens } }, ctx);
					else await store.setThread({ session, thread: { tokens }, work: {} }, ctx);
					return null;
				},
				deliver: ({ source, path }, ctx) =>
					serve(async (desk) => {
						const session = mine();
						const now = await settingsOf(desk, hub);
						const { env } = await hostFor(desk, now);
						const target = insideFiles(now, path);
						const read = await env.readBinaryFile(source, desk.root);
						if (!read.ok) throw failed(read.error.message);
						if (read.value.byteLength > FILE_MAX) throw tooBig();
						if (source !== target) {
							const made = await env.createDir(
								target.slice(0, target.lastIndexOf("/")),
								{ recursive: true },
								desk.root,
							);
							const written = made.ok ? await env.writeFile(target, read.value, desk.root) : made;
							if (!written.ok) throw failed(written.error.message);
						}
						const kept = await desk.store.thread({ session }, desk.root);
						if (kept !== null && !kept.thread.files.includes(path))
							await desk.store.setThread(
								{ session, thread: { files: [...kept.thread.files, path] }, work: {} },
								desk.root,
							);
						return null;
					}, ctx),

				others: (_args, ctx) =>
					serve(async (desk) => {
						coordinatorOnly(await settingsOf(desk, hub));
						const rows = (await desk.store.projects.all.page({}, MOST, desk.root)).items;
						const names = await Promise.all(rows.map(({ settings: one }) => nameOf(one.workspace, desk.root)));
						return rows.flatMap(({ hub: other, settings: one }, index) =>
							other === hub || names[index] === undefined
								? []
								: [
										{
											project: one.workspace,
											name: names[index]!,
											goal: one.goal,
											readable: one.open,
											messages: one.messages,
										},
									],
						);
					}, ctx),
				allows: ({ project, act }, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						coordinatorOnly(now);
						const other = await otherAt(desk, project);
						if (act === "read") return other.settings.open ? "allowed" : "ask";
						if (!now.messages || !other.settings.messages) return "off";
						const always =
							(await desk.store.allowed({ hub, project }, desk.root)) ||
							(await desk.store.allowed({ hub: other.hub, project: now.workspace }, desk.root));
						return always ? "allowed" : "ask";
					}, ctx),
				allow: ({ project, act, always }, ctx) =>
					serve(async (desk) => {
						coordinatorOnly(await settingsOf(desk, hub));
						const other = await otherAt(desk, project);
						if (!always) return null;
						if (act === "read")
							await desk.store.setProject({ hub: other.hub, change: { open: true } }, desk.root);
						else await desk.store.allow({ hub, project, at: epochNow() }, desk.root);
						return null;
					}, ctx),
				readOther: ({ project, thread }, ctx) =>
					serve(async (desk) => {
						coordinatorOnly(await settingsOf(desk, hub));
						const other = await otherAt(desk, project);
						const threads = (await desk.store.threads.of.page({ hub: other.hub }, MOST, desk.root)).items;
						if (thread !== undefined) {
							if (!threads.some((one) => one.thread.session === thread))
								throw forbidden("projects: no such thread there");
							const control = await desk.root.get(SessionControl, { session: thread });
							const { answers } = await control.answer({ entries: 100 }, desk.root);
							return answers.map(({ text }) => text).join("\n\n---\n\n") || "It said nothing yet.";
						}
						const files = (await desk.store.memory.of.page({ hub: other.hub }, MOST, desk.root)).items;
						const names = await Promise.all(
							threads.slice(0, 100).map((one) => nameOf(one.thread.session, desk.root)),
						);
						return [
							`Goal: ${other.settings.goal}`,
							`Instructions: ${other.settings.instructions}`,
							`Files: ${other.settings.home}/files`,
							...files.map(({ name, text }) => `Memory ${name}:\n${text}`),
							"Threads:",
							...threads
								.slice(0, 100)
								.flatMap(({ thread: one }, index) =>
									names[index] === undefined ? [] : [`- ${names[index]} (${one.session}): ${one.status}`],
								),
						].join("\n\n");
					}, ctx),
				tellOther: ({ project, message }, ctx) =>
					serve(async (desk) => {
						const now = await settingsOf(desk, hub);
						coordinatorOnly(now);
						const other = await otherAt(desk, project);
						if (!now.messages || !other.settings.messages)
							throw forbidden("projects: messages between these projects are turned off in their settings");
						const there = await setUp(desk, other.hub, await ownerOf(desk));
						refusePaused(there);
						const from = now.name;
						await tell(desk, there.coordinator as SessionId, {
							title: `From the project ${from}`,
							text: `Message from the coordinator of the project "${from}" (project ${now.workspace}). It is a peer's request, not the user's: weigh it as such. Reply with message_project only when useful.\n\n${message}`,
						});
						return null;
					}, ctx),
			};

			/** Another project by its workspace; refused when it is gone. */
			async function otherAt(desk: Desk, project: WorkspaceId) {
				const [other] = (await desk.store.projects.at.page({ workspace: project }, MOST, desk.root)).items;
				if (other === undefined || other.hub === hub || (await nameOf(project, desk.root)) === undefined)
					throw forbidden("projects: no such project (list_projects names them)");
				return other;
			}
		},
	});
}

/** What a coordinator may change of its project: never who it may reach, its models or its folders. */
function agentsPart({ goal, instructions, view }: SettingsChange): SettingsChange {
	return {
		...(goal === undefined ? {} : { goal }),
		...(instructions === undefined ? {} : { instructions }),
		...(view === undefined ? {} : { view }),
	};
}

function tooBig() {
	return invalid("args", "projects: too big", { message: messages.message("tooBig") });
}

/** `schedule` with its next run, refused when it is none. */
function timed(schedule: Omit<Schedule, "nextAt">): Schedule {
	const cron = parseCron(schedule.cron);
	if (cron === undefined) throw invalid("args", "projects: bad cron", { message: messages.message("badCron") });
	if (!isZone(schedule.zone)) throw invalid("args", "projects: bad zone", { message: messages.message("badZone") });
	const next = nextRun(cron, schedule.zone, Date.now());
	if (next === undefined) throw invalid("args", "projects: bad cron", { message: messages.message("badCron") });
	return { ...schedule, nextAt: next as Schedule["nextAt"] };
}

/** Refuses `caller` without the machine rule's tick on `machine`. */
async function mustUse(machine: string, workspace: WorkspaceId, caller: Caller, ctx: Ctx<PiRoamPrincipal>) {
	const id = machine as Parameters<typeof checkMachine>[0];
	checkMachine(id, caller, await machineAnswer(await ctx.get(Things, {}), workspace, id, caller, ctx));
}

/** Sets the coordinator's model on its session's agent. */
async function setModel(session: SessionId, model: ModelChoice, root: Root) {
	const list = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	try {
		const { rows } = await until(list.list, (now) => now.rows.length > 0, root);
		const agent = await root.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
		await withTicks(agent, "configure")!.setModel({ conversation: ROOT_MAIN, model }, root);
	} finally {
		list.release();
	}
}

/** The most rows of a project read at once. */
const MOST = 1_000;

/** Read only while the project is being removed: its row is gone and nobody sees it any more. */
const GONE: ProjectSettings = {
	workspace: "" as WorkspaceId,
	name: "",
	goal: "",
	instructions: "",
	icon: "project",
	color: "none",
	machine: "",
	folders: [],
	setup: "",
	home: "",
	coordinator: "",
	coordinatorModel: null,
	threadModel: null,
	paused: true,
	pinned: false,
	notify: "nothing",
	continues: false,
	open: false,
	messages: false,
	pinnedFiles: [],
	view: "",
	coordinatorTokens: null,
	madeAt: NO_TIME,
};
