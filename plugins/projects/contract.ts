// Projects: a workspace kind whose sessions are one coordinator and its threads, and the hub, a fixed thing in each
// project that holds what they share. The hub comes down to every session in the project, which is how their agents get
// the project's prompt and tools. Data only: every facet imports it.
import {
	arr,
	bool,
	bytes,
	defineSummary,
	EpochMs,
	editor,
	type IdOf,
	int,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	participant,
	SessionId,
	type Static,
	str,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { COLORS, ICON_NAMES } from "./look.ts";
import { messages } from "./messages.ts";
import { projectsPlugin } from "./plugin.ts";

export const INSTRUCTIONS_MAX = 32_768;
export const GOAL_MAX = 8_000;
export const FILE_MAX = 25 * 1024 * 1024;

export const IconId = oneOf(...ICON_NAMES);
export const ColorId = oneOf(...COLORS);
/** What a person is told about: every message, the coordinator and what needs them, only what needs them, nothing. */
export const NOTIFY = ["all", "coordinator", "needs-you", "nothing"] as const;
export const Notify = oneOf(...NOTIFY);

const Title = str({ min: 1, max: 200 });
const Folder = str({ min: 1, max: 4_000 });
const ModelOrNull = union([ModelChoice, nul()]);

/** The Projects app (`afzal.projects.app`). */
export const ProjectsApp = projectsPlugin.app("app");

/** What a new project starts with. Its look is picked from its name when left out. */
const PROJECT_INPUT = {
	goal: opt(str({ max: GOAL_MAX })),
	icon: opt(IconId),
	color: opt(ColorId),
	/** Git repositories (or plain folders) its threads work on. */
	folders: opt(arr(Folder, { max: 20 })),
	/** The machine it works on; left out: This device. */
	machine: opt(MachineId),
	model: opt(ModelOrNull),
};
export const ProjectInput = obj(PROJECT_INPUT);

/**
 * What lists show of a project, kept by the server: its look, and what waits for its person. Everyone who sees its row
 * sees it, so it names nothing.
 */
export const ProjectSummary = defineSummary({
	version: 1,
	schema: obj({
		icon: IconId,
		color: ColorId,
		pinned: bool(),
		paused: bool(),
		notify: Notify,
		waiting: int({ min: 0 }),
		unread: int({ min: 0 }),
		working: int({ min: 0 }),
		/** When the coordinator last answered. */
		told: int({ min: 0 }),
	}),
	fields: ["waiting"],
});
export type ProjectSummary = Static<typeof ProjectSummary.schema>;

export const Project = projectsPlugin.workspace("project", {
	leaf: false,
	make: { atLeast: editor, for: "people" },
	input: ProjectInput,
	showsThings: true,
	summary: ProjectSummary,
});

/** The sessions right in a project, the newest first. */
export const ProjectSessions = projectsPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "here",
	sort: [{ by: "madeAt", dir: "desc" }],
});

/** Every project the reader is let in on, the one last worked in first. */
export const AllProjects = projectsPlugin.selection("all", {
	kinds: [Project],
	depth: "everything",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

export const Tokens = obj({ input: num(), output: num(), cacheRead: num(), cacheWrite: num() });
export type Tokens = Static<typeof Tokens>;

/** What a project's settings hold. */
export const ProjectSettings = obj({
	workspace: WorkspaceId,
	/** The project's name as its agents read it: the workspace's, kept in step by `watch.ts`. */
	name: str(),
	goal: str(),
	instructions: str(),
	icon: IconId,
	color: ColorId,
	machine: str(),
	/** The repositories every thread gets a worktree of. */
	folders: arr(str()),
	/** Run in a new thread's folder before it starts. */
	setup: str(),
	/** The project's own folder on its machine, once made: `files` is its Context, `threads` where threads work. */
	home: str(),
	/** The coordinator's session; `""` until it is made. */
	coordinator: str(),
	coordinatorModel: ModelOrNull,
	threadModel: ModelOrNull,
	paused: bool(),
	/** Its own pick among the pinned. */
	pinned: bool(),
	notify: Notify,
	/** A run stopped by a usage limit goes on later by itself. */
	continues: bool(),
	/** The other projects' agents may read this one. */
	open: bool(),
	/** This project and the others may message each other. */
	messages: bool(),
	pinnedFiles: arr(str()),
	/** The thing shown in its Custom view; `""`: none. */
	view: str(),
	/** What the coordinator spent, once it answered. */
	coordinatorTokens: union([Tokens, nul()]),
	madeAt: EpochMs,
});
export type ProjectSettings = Static<typeof ProjectSettings>;

/** The settings a person changes in place, each left out kept. */
export const SettingsChange = obj({
	goal: opt(str({ max: GOAL_MAX })),
	instructions: opt(str({ max: INSTRUCTIONS_MAX })),
	icon: opt(IconId),
	color: opt(ColorId),
	coordinatorModel: opt(ModelOrNull),
	threadModel: opt(ModelOrNull),
	pinned: opt(bool()),
	notify: opt(Notify),
	continues: opt(bool()),
	open: opt(bool()),
	messages: opt(bool()),
	pinnedFiles: opt(arr(str({ max: 4_000 }), { max: 200 })),
	view: opt(str({ max: 200 })),
});
export type SettingsChange = Static<typeof SettingsChange>;

export const Step = obj({ title: str({ max: 200 }), done: bool() });
export type Step = Static<typeof Step>;

export const Pull = obj({
	number: int(),
	title: str(),
	url: str(),
	state: oneOf("open", "merged", "closed"),
	draft: bool(),
	approved: bool(),
	merging: bool(),
	checks: oneOf("none", "pending", "passed", "failed"),
});
export type Pull = Static<typeof Pull>;

/** A thread, beside its session's own row (its name, whether it runs). */
export const ThreadRow = obj({
	session: SessionId,
	/** One line on where it stands, by its agent. */
	status: str(),
	steps: arr(Step),
	/** What it asks, while it waits for an answer; `""`: nothing. */
	question: str(),
	resolved: bool(),
	pinned: bool(),
	unread: bool(),
	/** When it asks for attention again (0: never). */
	remindAt: EpochMs,
	branch: str(),
	pull: union([Pull, nul()]),
	/** The schedule that started it; `""`: none. */
	schedule: str(),
	files: arr(str()),
	tokens: union([Tokens, nul()]),
	startedAt: EpochMs,
});
export type ThreadRow = Static<typeof ThreadRow>;

export const Schedule = obj({
	id: str(),
	name: str(),
	task: str(),
	cron: str(),
	zone: str(),
	on: bool(),
	nextAt: EpochMs,
	lastAt: EpochMs,
	runs: int(),
});
export type Schedule = Static<typeof Schedule>;

export const MemoryFile = obj({ name: str(), text: str(), at: EpochMs });
export type MemoryFile = Static<typeof MemoryFile>;

/** An entry of the project's files; `path` from their folder, with `/`. */
export const FileRow = obj({ path: str(), folder: bool(), size: num(), at: EpochMs });
export type FileRow = Static<typeof FileRow>;

const ThreadOrder = obj({ title: Title, task: str({ min: 1, max: 100_000 }), model: opt(ModelOrNull) });
export type ThreadOrder = Static<typeof ThreadOrder>;

const ScheduleDraft = {
	name: Title,
	task: str({ min: 1, max: 20_000 }),
	cron: str({ min: 1, max: 200 }),
	zone: str({ min: 1, max: 100 }),
};

const MemoryName = str({ min: 1, max: 100, pattern: "^[A-Za-z0-9][A-Za-z0-9._ -]*\\.md$" });
const Path = str({ max: 4_000 });

/** Another project as an agent may see it. */
export const OtherProject = obj({ project: WorkspaceId, name: str(), goal: str(), readable: bool(), messages: bool() });

/**
 * The hub (`afzal.projects.hub`), one fixed in each project. Read is what everyone in the project sees; Steer (people)
 * runs its threads; Edit changes its settings; Work is its sessions' agents' part, where the server tells the
 * coordinator from a thread by the calling session.
 */
export const HubKind = projectsPlugin.thing("hub", {
	version: 1,
	state: {
		settings: ProjectSettings,
		threads: arr(ThreadRow),
		schedules: arr(Schedule),
		memory: arr(MemoryFile),
		/** The calling session's part in the project; `none` for people. */
		role: oneOf("coordinator", "thread", "none"),
		/** What the calling session's agent is told about the project, in Markdown. */
		brief: str(),
	},
	methods: {
		set: method(SettingsChange),
		addFolder: method(obj({ folder: Folder })),
		removeFolder: method(obj({ folder: Folder })),
		setSetup: method(obj({ setup: str({ max: 20_000 }) })),
		pause: method(obj({ paused: bool() })),
		restart: method(),
		/** The coordinator's first turn: look around the repositories and propose what to do. */
		kickOff: method(),
		/** Goes on with the work of a session of the caller's, which stays as it is. */
		bringIn: method(obj({ session: SessionId })),

		start: method(ThreadOrder, obj({ session: SessionId })),
		mark: method(
			obj({
				sessions: arr(SessionId, { min: 1, max: 500 }),
				resolved: opt(bool()),
				pinned: opt(bool()),
				unread: opt(bool()),
				remindAt: opt(EpochMs),
			}),
		),
		stopThread: method(obj({ session: SessionId })),
		addSchedule: method(obj(ScheduleDraft), obj({ schedule: str() })),
		changeSchedule: method(
			obj({
				schedule: str(),
				name: opt(ScheduleDraft.name),
				task: opt(ScheduleDraft.task),
				cron: opt(ScheduleDraft.cron),
				zone: opt(ScheduleDraft.zone),
				on: opt(bool()),
			}),
		),
		removeSchedule: method(obj({ schedule: str() })),
		runSchedule: method(obj({ schedule: str() })),

		writeMemory: method(obj({ name: MemoryName, text: str({ max: 200_000 }) })),
		/** Adds a line at a file's end, in one commit: threads remember at the same time. */
		addMemory: method(obj({ name: MemoryName, note: str({ min: 1, max: 4_000 }) })),
		removeMemory: method(obj({ name: MemoryName })),

		files: method(obj({}), arr(FileRow)),
		readFile: method(obj({ path: Path }), bytes()),
		putFile: method(obj({ path: Path, data: bytes() })),
		makeFolder: method(obj({ path: Path })),
		removeFile: method(obj({ path: Path })),

		// Work: the project's agents'.
		say: method(obj({ session: SessionId, message: str({ min: 1, max: 100_000 }) })),
		answers: method(
			obj({ session: SessionId, entries: opt(int({ min: 1, max: 100 })) }),
			obj({ working: bool(), answers: arr(obj({ text: str(), at: EpochMs })) }),
		),
		stop: method(obj({ session: SessionId }), obj({ stopped: bool() })),
		progress: method(obj({ status: opt(str({ max: 200 })), steps: opt(arr(Step, { max: 20 })) })),
		asked: method(obj({ question: str({ max: 2_000 }), request: str({ min: 1, max: 200 }) })),
		spent: method(obj({ tokens: Tokens })),
		deliver: method(obj({ source: Folder, path: Path })),
		others: method(obj({}), arr(OtherProject)),
		readOther: method(obj({ project: WorkspaceId, thread: opt(SessionId) }), str()),
		tellOther: method(obj({ project: WorkspaceId, message: str({ min: 1, max: 20_000 }) })),
		/** Whether an act on another project may go ahead without asking (`allowed`), after a person's `once` too. */
		allows: method(obj({ project: WorkspaceId, act: oneOf("read", "message") }), oneOf("allowed", "ask", "off")),
		allow: method(obj({ project: WorkspaceId, act: oneOf("read", "message"), always: bool() })),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["settings", "threads", "schedules", "memory", "role", "brief", "files", "readFile"],
			atLeast: viewer,
		},
		steer: {
			label: messages.message("tickSteer"),
			for: "people",
			gives: [
				"read",
				"start",
				"mark",
				"stopThread",
				"addSchedule",
				"changeSchedule",
				"removeSchedule",
				"runSchedule",
				"writeMemory",
				"removeMemory",
				"putFile",
				"makeFolder",
				"removeFile",
				"pause",
				"restart",
				"kickOff",
				"bringIn",
			],
			atLeast: participant,
		},
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["steer", "set", "addFolder", "removeFolder", "setSetup"],
			atLeast: editor,
		},
		work: {
			label: messages.message("tickWork"),
			for: "agents",
			gives: [
				"read",
				"set",
				"start",
				"mark",
				"addSchedule",
				"changeSchedule",
				"removeSchedule",
				"writeMemory",
				"addMemory",
				"removeMemory",
				"say",
				"answers",
				"stop",
				"progress",
				"asked",
				"spent",
				"deliver",
				"others",
				"readOther",
				"tellOther",
				"allows",
				"allow",
			],
			atLeast: participant,
		},
	},
	input: obj({ ...PROJECT_INPUT, name: Title }),
});
export type HubId = IdOf<typeof HubKind>;
export const HubId = str<HubId>();

/** A thread's question: options to pick from, or words of one's own. */
export const QuestionInput = obj({
	question: str({ min: 1, max: 2_000 }),
	options: arr(obj({ label: str({ min: 1, max: 200 }), detail: opt(str({ max: 500 })), recommended: opt(bool()) }), {
		max: 8,
	}),
});
export const Question = projectsPlugin.request("question", {
	version: 1,
	input: QuestionInput,
	answer: obj({ text: str({ min: 1, max: 10_000 }) }),
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	title: messages.message("questionTitle"),
	describe: ({ question }) => question,
	waiting: "Waiting for your answer",
	toAgent: (outcome) => {
		if (outcome.kind === "resolved") return `They answered: ${outcome.result.text}`;
		return outcome.kind === "declined"
			? "They declined to answer: decide yourself, or stop and say what you need."
			: undefined;
	},
});

/** May this project read or message another one? */
export const Crossing = projectsPlugin.request("crossing", {
	version: 1,
	input: obj({ act: oneOf("read", "message"), project: str({ max: 200 }), message: opt(str({ max: 20_000 })) }),
	answer: obj({ allow: oneOf("once", "always", "deny") }),
	answeredBy: { atLeast: editor },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("crossingTitle"),
	describe: ({ act, project, message }) =>
		act === "read" ? `Read the project ${project}` : `Send to the project ${project}:\n\n${message ?? ""}`,
	waiting: "Waiting for your answer",
});

/** What a thread's first input shows: its title; the task is the model's to read. */
export const ThreadBrief = projectsPlugin.entry<{ readonly title: string; readonly task: string }>("brief");

/** A thread's news in the coordinator's conversation. */
export type ThreadNewsData = {
	readonly session: string;
	readonly title: string;
	readonly outcome: "done" | "failed" | "asks" | "started" | "checks" | "review" | "merged";
	readonly text: string;
	readonly files: string[];
};
export const ThreadNews = projectsPlugin.entry<ThreadNewsData>("news");

/** A line from the plugin or another project in a conversation. */
export const Note = projectsPlugin.entry<{ readonly title: string; readonly text: string }>("note");

/** The direct tools with a card of their own in the transcript. */
export const START_TOOL = "start_thread";
export const SUGGEST_TOOL = "suggest_threads";
export const SETUP_TOOL = "recommend_setup";

export const SuggestArgs = obj({
	threads: arr(
		obj({
			title: Title,
			summary: str({ min: 1, max: 300 }),
			task: str({ min: 1, max: 20_000 }),
		}),
		{ min: 1, max: 8 },
	),
});
export type SuggestArgs = Static<typeof SuggestArgs>;

export const SetupArgs = obj({
	folders: opt(arr(obj({ folder: Folder, why: str({ max: 300 }) }), { max: 10 })),
	schedules: opt(arr(obj({ ...ScheduleDraft, why: opt(str({ max: 300 })) }), { max: 10 })),
	instructions: opt(str({ max: INSTRUCTIONS_MAX })),
});
export type SetupArgs = Static<typeof SetupArgs>;
