// The projects store: each project's settings, its threads, schedules and memory, keyed by the project's hub. It checks
// no caller: the hub's ticks do.
import {
	and,
	bool,
	EpochMs,
	eq,
	type FacetHost,
	json,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	type Static,
	str,
	union,
	unknown,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { HubId, MemoryFile, ProjectSettings, Schedule, ThreadRow } from "./contract.ts";
import { projectsPlugin } from "./plugin.ts";

/** What the server keeps of a thread beside what everyone sees. */
export const ThreadWork = obj({
	/** The folders it was given, each a worktree of a project folder (or that folder itself, where it is no repository). */
	folder: str(),
	/** The newest answer the coordinator was told about. */
	reportedAt: EpochMs,
	/** The pull request's head whose failed checks it was told about. */
	failedHead: str(),
	/** How many reviews and comments its pull request had when last told. */
	comments: str(),
	/** Whether it follows its pull request. */
	watches: bool(),
	/** When a run a usage limit stopped is tried again (0: never). */
	retryAt: EpochMs,
	/** The request that asks its question, and when it asked. */
	request: str(),
	askedAt: EpochMs,
	/** When its run last ended without an answer the coordinator knows of. */
	failedAt: EpochMs,
});
export type ThreadWork = Static<typeof ThreadWork>;

export const ProjectRow = obj({ hub: HubId, settings: ProjectSettings });
export const KeptThread = obj({ hub: HubId, thread: ThreadRow, work: ThreadWork });

const Projects = projectsPlugin.table("projects", {
	version: 1,
	columns: { hub: HubId, workspace: WorkspaceId, settings: json(ProjectSettings, { version: 1 }) },
	key: ["hub"],
	indexes: { by_workspace: ["workspace"] },
});
const Threads = projectsPlugin.table("threads", {
	version: 1,
	columns: {
		session: SessionId,
		hub: HubId,
		thread: json(ThreadRow, { version: 1 }),
		work: json(ThreadWork, { version: 1 }),
	},
	key: ["session"],
	indexes: { by_hub: ["hub"] },
});
const Schedules = projectsPlugin.table("schedules", {
	version: 1,
	columns: { hub: HubId, id: str(), schedule: json(Schedule, { version: 1 }) },
	key: ["hub", "id"],
});
const Memory = projectsPlugin.table("memory", {
	version: 1,
	columns: { hub: HubId, name: str(), text: str(), at: EpochMs },
	key: ["hub", "name"],
});
/** What a person let a project do to another for good. */
const Allowed = projectsPlugin.table("allowed", {
	version: 1,
	columns: { hub: HubId, project: WorkspaceId, at: EpochMs },
	key: ["hub", "project"],
});

export const ProjectsStore = projectsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		projects: queries(ProjectRow, {
			all: obj({}),
			one: obj({ hub: HubId }),
			at: obj({ workspace: WorkspaceId }),
		}),
		threads: queries(KeptThread, { of: obj({ hub: HubId }), one: obj({ session: SessionId }) }),
		schedules: queries(Schedule, { of: obj({ hub: HubId }) }),
		memory: queries(MemoryFile, { of: obj({ hub: HubId }) }),
		project: method(obj({ hub: HubId }), union([ProjectSettings, nul()])),
		thread: method(obj({ session: SessionId }), union([KeptThread, nul()])),
		putProject: method(obj({ hub: HubId, settings: ProjectSettings })),
		/** Changes the fields `change` holds (`ProjectSettings`'), in one commit. */
		setProject: method(obj({ hub: HubId, change: unknown() })),
		putThread: method(KeptThread),
		/** Changes the fields `thread` and `work` hold, in one commit; nothing for a thread that went. */
		setThread: method(obj({ session: SessionId, thread: unknown(), work: unknown() })),
		putSchedule: method(obj({ hub: HubId, schedule: Schedule })),
		dropSchedule: method(obj({ hub: HubId, id: str() })),
		putMemory: method(obj({ hub: HubId, name: str(), text: str(), at: EpochMs })),
		addMemory: method(obj({ hub: HubId, name: str(), note: str(), at: EpochMs })),
		dropMemory: method(obj({ hub: HubId, name: str() })),
		allowed: method(obj({ hub: HubId, project: WorkspaceId }), bool()),
		allow: method(obj({ hub: HubId, project: WorkspaceId, at: EpochMs })),
		disallow: method(obj({ hub: HubId })),
		forgetThread: method(obj({ session: SessionId })),
		clear: method(obj({ hub: HubId })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ProjectsStore, (_params, self) => {
		const projects = self.table(Projects);
		const threads = self.table(Threads);
		const schedules = self.table(Schedules);
		const memory = self.table(Memory);
		const allowed = self.table(Allowed);
		return {
			projects: self.queries(
				projects,
				{ map: ({ hub, settings }) => ({ hub, settings }), reads: ["hub", "settings"] },
				{
					all: (_args: Record<never, never>) => query(Projects).orderBy((row) => row.hub),
					one: ({ hub }: { hub: HubId }) => query(Projects).where((row) => eq(row.hub, hub)),
					at: ({ workspace }: { workspace: WorkspaceId }) =>
						query(Projects).where((row) => eq(row.workspace, workspace)),
				},
			),
			threads: self.queries(
				threads,
				{ map: ({ hub, thread, work }) => ({ hub, thread, work }), reads: ["hub", "thread", "work"] },
				{
					of: ({ hub }: { hub: HubId }) => query(Threads).where((row) => eq(row.hub, hub)),
					one: ({ session }: { session: SessionId }) => query(Threads).where((row) => eq(row.session, session)),
				},
			),
			schedules: self.queries(
				schedules,
				{ map: ({ schedule }) => schedule, reads: ["schedule"] },
				{ of: ({ hub }: { hub: HubId }) => query(Schedules).where((row) => eq(row.hub, hub)) },
			),
			memory: self.queries(
				memory,
				{ map: ({ name, text, at }) => ({ name, text, at }), reads: ["name", "text", "at"] },
				{ of: ({ hub }: { hub: HubId }) => query(Memory).where((row) => eq(row.hub, hub)) },
			),
			project: ({ hub }, ctx) => self.tx(async (tx) => (await tx.get(projects, { hub }))?.settings ?? null, ctx),
			thread: ({ session }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(threads, { session });
					return row === undefined ? null : { hub: row.hub, thread: row.thread, work: row.work };
				}, ctx),
			putProject: ({ hub, settings }, ctx) =>
				self.tx(async (tx) => {
					tx.put(projects, { hub, workspace: settings.workspace, settings });
					return null;
				}, ctx),
			setProject: ({ hub, change }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(projects, { hub });
					if (row !== undefined)
						tx.put(projects, { ...row, settings: { ...row.settings, ...(change as Partial<ProjectSettings>) } });
					return null;
				}, ctx),
			putThread: ({ hub, thread, work }, ctx) =>
				self.tx(async (tx) => {
					tx.put(threads, { session: thread.session, hub, thread, work });
					return null;
				}, ctx),
			setThread: ({ session, thread, work }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(threads, { session });
					if (row !== undefined)
						tx.put(threads, {
							...row,
							thread: { ...row.thread, ...(thread as Partial<ThreadRow>) },
							work: { ...row.work, ...(work as object) },
						});
					return null;
				}, ctx),
			putSchedule: ({ hub, schedule }, ctx) =>
				self.tx(async (tx) => {
					tx.put(schedules, { hub, id: schedule.id, schedule });
					return null;
				}, ctx),
			dropSchedule: ({ hub, id }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(schedules, { hub, id });
					return null;
				}, ctx),
			putMemory: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(memory, row);
					return null;
				}, ctx),
			addMemory: ({ hub, name, note, at }, ctx) =>
				self.tx(async (tx) => {
					const text = (await tx.get(memory, { hub, name }))?.text.trimEnd() ?? "";
					tx.put(memory, { hub, name, text: `${text === "" ? "" : `${text}\n`}- ${note}\n`, at });
					return null;
				}, ctx),
			dropMemory: ({ hub, name }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(memory, { hub, name });
					return null;
				}, ctx),
			allowed: ({ hub, project }, ctx) =>
				self.tx(async (tx) => (await tx.get(allowed, { hub, project })) !== undefined, ctx),
			allow: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(allowed, row);
					return null;
				}, ctx),
			disallow: ({ hub }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(allowed, (row) => eq(row.hub, hub));
					return null;
				}, ctx),
			forgetThread: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(threads, { session });
					return null;
				}, ctx),
			clear: ({ hub }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(projects, { hub });
					tx.deleteWhere(threads, (row) => eq(row.hub, hub));
					tx.deleteWhere(schedules, (row) => and(eq(row.hub, hub)));
					tx.deleteWhere(memory, (row) => eq(row.hub, hub));
					tx.deleteWhere(allowed, (row) => eq(row.hub, hub));
					return null;
				}, ctx),
		};
	});
}
