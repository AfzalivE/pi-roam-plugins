// A project's tools and prompt on its sessions' workers: the coordinator's, or a thread's, as the server tells the
// session's role. Only a project's sessions hold a hub, so its tools are direct: they cost nothing elsewhere.
import {
	arr,
	defineFacet,
	int,
	obj,
	oneOf,
	opt,
	SessionId,
	str,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	chord,
	GenerationTask,
	hook,
	RequestSettled,
	raiseAsAgents,
	UsageDoc,
} from "@earendil-works/pi-roam/v1/worker";
import {
	againWhen,
	answered,
	defineTool,
	type HarnessTool,
	type HeldThing,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { MEMORY_INDEX } from "./brief.ts";
import {
	Crossing,
	HubKind,
	Question,
	QuestionInput,
	SETUP_TOOL,
	SetupArgs,
	START_TOOL,
	Step,
	SUGGEST_TOOL,
	SuggestArgs,
	type Tokens,
} from "./contract.ts";

type Held = HeldThing<typeof HubKind>;
/** The hub with what the project's agents may do on it. */
type Hub = NonNullable<ReturnType<typeof workOn>>;

const workOn = (held: Held) => withTicks(held.ref, "work");

export default defineFacet((_host, self) => {
	thingHarness(self, HubKind, (things) => {
		const held = things.at(-1);
		const hub = held === undefined ? undefined : workOn(held);
		if (held === undefined || hub === undefined) return {};
		/** The hub as it is at a call: the grant may have gone since the tools were offered. */
		const now = (): Hub => {
			const live = held.ref.state.value.kind === "live" ? workOn(held) : undefined;
			if (live === undefined) throw new Error("projects: this session is no longer in the project");
			return live;
		};
		const role = hub.role.value;
		return {
			prompt: [{ key: "project", render: () => workOn(held)?.brief.value || undefined }],
			tools: role === "coordinator" ? coordinatorTools(now) : role === "thread" ? threadTools(now) : [],
			hooks: [
				hook(GenerationTask, {
					onRunEnd: async (_end, api, context) => {
						const usage = await api.snapshot(UsageDoc, api.conversationId, context);
						const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
						for (const spent of [...Object.values(usage?.models ?? {}), ...Object.values(usage?.tools ?? {})]) {
							for (const key of Object.keys(tokens) as (keyof Tokens)[]) tokens[key] += spent[key] ?? 0;
						}
						await chord((ctx) => now().spent({ tokens }, ctx), context);
					},
				}),
			],
			again: againWhen([hub.role], (value) => value),
		};
	});
});

/** A tool the model calls itself. */
const direct = <T extends HarnessTool>(tool: T): HarnessTool => ({ ...tool, direct: true });

const THREAD_FROM = "`session` from list_threads or start_thread";
const PROJECT_FROM = "`project` from list_projects";
const DONE = {};

function coordinatorTools(hub: () => Hub): HarnessTool[] {
	return [
		direct(
			defineTool({
				name: START_TOOL,
				description:
					"Starts a thread of the project on one piece of work, in its own session (and its own worktree and branch of " +
					"each project repository). `task` is all it knows beside the project's goal, instructions and memory. " +
					"`model` only when the user asks for another one than the project's (ids: " +
					"pi__providers__model_provider__models, in a script). Answers `{ session }` at once; its news come to you.",
				parameters: obj({
					title: str({ min: 1, max: 200 }),
					task: str({ min: 1, max: 100_000 }),
					model: opt(ModelChoice),
				}),
				structuredOutputSchema: obj({ session: SessionId }),
				execute: async (order, _api, context) => answered(await chord((ctx) => hub().start(order, ctx), context)),
			}),
		),
		direct(
			defineTool({
				name: "message_thread",
				description: `Sends a message to a thread (${THREAD_FROM}): a follow-up, a correction, more context. It gets it at its next step, or starts a turn; its answer comes to you as news.`,
				parameters: obj({ session: SessionId, message: str({ min: 1, max: 100_000 }) }),
				structuredOutputSchema: obj({}),
				execute: async (args, _api, context) => {
					await chord((ctx) => hub().say(args, ctx), context);
					return answered(DONE);
				},
			}),
		),
		listThreads(hub),
		readThread(hub),
		direct(
			defineTool({
				name: "stop_thread",
				description: `Stops what a thread does now (${THREAD_FROM}).`,
				parameters: obj({ session: SessionId }),
				structuredOutputSchema: obj({}),
				execute: async (args, _api, context) => {
					await chord((ctx) => hub().stop(args, ctx), context);
					return answered(DONE);
				},
			}),
		),
		direct(
			defineTool({
				name: "resolve_threads",
				description: `Marks threads resolved, or open again with \`open: "yes"\` (${THREAD_FROM}).`,
				parameters: obj({ sessions: arr(SessionId, { min: 1, max: 100 }), open: opt(oneOf("yes")) }),
				structuredOutputSchema: obj({}),
				execute: async ({ sessions, open }, _api, context) => {
					await chord((ctx) => hub().mark({ sessions, resolved: open === undefined }, ctx), context);
					return answered(DONE);
				},
			}),
		),
		direct(
			defineTool({
				name: SUGGEST_TOOL,
				description:
					"Offers the user threads to start with a click, as a card in this conversation. Nothing starts by itself. " +
					"`summary` is the line they read, `task` what the thread is given. Don't list them again in your answer.",
				parameters: SuggestArgs,
				structuredOutputSchema: obj({}),
				replay: "safe",
				execute: async () => answered(DONE),
			}),
		),
		direct(
			defineTool({
				name: SETUP_TOOL,
				description:
					"Recommends a setup for the project, as a card the user picks from: repository folders (full paths on the " +
					"project's machine), schedules (five-field `cron`, `zone` such as Europe/Lisbon) and instructions. Nothing " +
					"changes until they press Update setup.",
				parameters: SetupArgs,
				structuredOutputSchema: obj({}),
				replay: "safe",
				execute: async () => answered(DONE),
			}),
		),
		direct(
			defineTool({
				name: "schedule_task",
				description:
					"Puts recurring work on a schedule: each run is a new thread given `task`. `cron` has five fields; `zone` is a " +
					"time zone name (this machine's: " +
					`${Intl.DateTimeFormat().resolvedOptions().timeZone}). Answers \`{ schedule }\`.`,
				parameters: obj({
					name: str({ min: 1, max: 200 }),
					task: str({ min: 1, max: 20_000 }),
					cron: str({ min: 1, max: 200 }),
					zone: str({ min: 1, max: 100 }),
				}),
				structuredOutputSchema: obj({ schedule: str() }),
				execute: async (args, _api, context) =>
					answered(await chord((ctx) => hub().addSchedule(args, ctx), context)),
			}),
		),
		direct(
			defineTool({
				name: "change_schedule",
				description:
					"Changes a schedule (`schedule` from list_schedules): only the fields given; `state` turns it on or off, or removes it.",
				parameters: obj({
					schedule: str(),
					name: opt(str({ min: 1, max: 200 })),
					task: opt(str({ min: 1, max: 20_000 })),
					cron: opt(str({ min: 1, max: 200 })),
					zone: opt(str({ min: 1, max: 100 })),
					state: opt(oneOf("on", "off", "removed")),
				}),
				structuredOutputSchema: obj({}),
				execute: async ({ state, schedule, ...fields }, _api, context) => {
					await chord(
						(ctx) =>
							state === "removed"
								? hub().removeSchedule({ schedule }, ctx)
								: hub().changeSchedule(
										{ schedule, ...fields, ...(state === undefined ? {} : { on: state === "on" }) },
										ctx,
									),
						context,
					);
					return answered(DONE);
				},
			}),
		),
		direct(
			defineTool({
				name: "list_schedules",
				description: "Lists the project's schedules, as JSON.",
				parameters: obj({}),
				structuredOutputSchema: str(),
				replay: "safe",
				execute: async () => answered(JSON.stringify(hub().schedules.value)),
			}),
		),
		direct(
			defineTool({
				name: "update_project",
				description:
					"Changes the project's `goal` or its `instructions` (what every new thread is told, whole), when the user asks.",
				parameters: obj({ goal: opt(str({ max: 8_000 })), instructions: opt(str({ max: 32_768 })) }),
				structuredOutputSchema: obj({}),
				execute: async (args, _api, context) => {
					await chord((ctx) => hub().set(args, ctx), context);
					return answered(DONE);
				},
			}),
		),
		direct(
			defineTool({
				name: "list_projects",
				description:
					"Lists the user's other projects: `project`, name, goal, and whether you may read and message them.",
				parameters: obj({}),
				structuredOutputSchema: str(),
				replay: "safe",
				execute: async (_args, _api, context) =>
					answered(JSON.stringify(await chord((ctx) => hub().others({}, ctx), context))),
			}),
		),
		crossing(hub, "read"),
		crossing(hub, "message"),
		...memoryTools(hub),
	];
}

const CrossArgs = obj({ project: WorkspaceId, thread: opt(SessionId), message: opt(str({ min: 1, max: 20_000 })) });

/** Reads or messages another project; the user is asked first, unless they allowed it for good. */
function crossing(hub: () => Hub, act: "read" | "message"): HarnessTool {
	return direct(
		defineTool({
			name: `${act}_project`,
			description:
				act === "read"
					? `Reads another project (${PROJECT_FROM}): its goal, instructions, memory and threads, or one thread's answers. The user is asked first.`
					: `Sends \`message\` to another project's coordinator (${PROJECT_FROM}). The user is asked first. An answer, if any, comes as a message.`,
			parameters: CrossArgs,
			structuredOutputSchema: str(),
			execute: async ({ project, thread, message }, api, context) => {
				if (act === "message" && message === undefined) throw new Error("message_project: `message` is missing");
				const asked = await api.memo<string>("afzal.projects.asked", context);
				const settled = asked === undefined ? undefined : await api.readSignal(RequestSettled, asked, context);
				if (settled === undefined) {
					const may = await chord((ctx) => hub().allows({ project, act }, ctx), context);
					if (may === "off") throw new Error("Messages between these projects are turned off in their settings.");
					if (may === "ask") {
						const others = await chord((ctx) => hub().others({}, ctx), context);
						const { request } = await raiseAsAgents(
							Crossing,
							{
								input: {
									act,
									project: others.find((one) => one.project === project)?.name ?? project,
									...(message === undefined ? {} : { message }),
								},
								why:
									act === "read"
										? "The coordinator wants to read another project."
										: "The coordinator wants to write to another project.",
							},
							context,
						);
						await api.memo("afzal.projects.asked", request, context);
						return { kind: "sleep", signals: [RequestSettled.key(request)] };
					}
				} else {
					const answer =
						settled.kind === "value" && settled.value.status === "resolved" ? settled.value.result : undefined;
					const allow = (answer as { allow?: string } | undefined)?.allow;
					if (allow !== "once" && allow !== "always") throw new Error("The user did not allow it.");
					await chord((ctx) => hub().allow({ project, act, always: allow === "always" }, ctx), context);
				}
				if (act === "read")
					return answered(
						await chord(
							(ctx) => hub().readOther({ project, ...(thread === undefined ? {} : { thread }) }, ctx),
							context,
						),
					);
				await chord((ctx) => hub().tellOther({ project, message: message! }, ctx), context);
				return answered("Sent.");
			},
		}),
	);
}

function threadTools(hub: () => Hub): HarnessTool[] {
	return [
		direct(
			defineTool({
				name: "update_progress",
				description:
					"Shows the user where you stand: `status`, one line (what you do now, or what came of it), and `steps`, your whole " +
					"plan each time, done ones marked.",
				parameters: obj({ status: opt(str({ max: 200 })), steps: opt(arr(Step, { max: 20 })) }),
				structuredOutputSchema: obj({}),
				replay: "safe",
				execute: async (args, _api, context) => {
					await chord((ctx) => hub().progress(args, ctx), context);
					return answered(DONE);
				},
			}),
		),
		direct(
			defineTool({
				name: "ask_user",
				description:
					"Asks the user a question, shown here and in the project's main conversation. Give `options` where the answer is " +
					"a choice (mark at most one `recommended`); they may also write their own. End your turn after it: the answer comes as a message.",
				parameters: QuestionInput,
				structuredOutputSchema: obj({ request: str() }),
				execute: async (input, _api, context) => {
					const { request } = await raiseAsAgents(
						Question,
						{ input, why: "The thread needs your answer to go on." },
						context,
					);
					await chord((ctx) => hub().asked({ question: input.question, request }, ctx), context);
					return answered({ request });
				},
			}),
		),
		direct(
			defineTool({
				name: "share_file",
				description:
					"Puts a file into the project's files, where the user and every thread find it. `source` is its full path; `path` " +
					"where it goes there, such as reports/latency.md. Sharing it again replaces it. 25 MB at most.",
				parameters: obj({ source: str({ min: 1, max: 4_000 }), path: str({ min: 1, max: 1_000 }) }),
				structuredOutputSchema: obj({}),
				execute: async (args, _api, context) => {
					await chord((ctx) => hub().deliver(args, ctx), context);
					return answered(DONE);
				},
			}),
		),
		listThreads(hub),
		...memoryTools(hub),
	];
}

function listThreads(hub: () => Hub): HarnessTool {
	return direct(
		defineTool({
			name: "list_threads",
			description:
				"Lists the project's threads, the newest last, as JSON: `session`, status, steps, open question, branch and pull request.",
			parameters: obj({ resolved: opt(oneOf("too")) }),
			structuredOutputSchema: str(),
			replay: "safe",
			execute: async ({ resolved }) =>
				answered(
					JSON.stringify(
						hub()
							.threads.value.filter((thread) => resolved !== undefined || !thread.resolved)
							.map(({ session, status, steps, question, branch, pull, files, resolved: done }) => ({
								session,
								status,
								steps: steps.map((step) => `${step.done ? "[x]" : "[ ]"} ${step.title}`),
								...(question === "" ? {} : { question }),
								...(branch === "" ? {} : { branch }),
								...(pull === null ? {} : { pull }),
								...(files.length === 0 ? {} : { files }),
								...(done ? { resolved: true } : {}),
							})),
					),
				),
		}),
	);
}

function readThread(hub: () => Hub): HarnessTool {
	return direct(
		defineTool({
			name: "read_thread",
			description: `Reads a thread's final answers among its newest entries (${THREAD_FROM}), and whether it works now.`,
			parameters: obj({ session: SessionId, entries: opt(int({ min: 1, max: 100 })) }),
			structuredOutputSchema: str(),
			replay: "safe",
			execute: async (args, _api, context) => {
				const { working, answers } = await chord((ctx) => hub().answers(args, ctx), context);
				const said = answers.map(({ text }) => text).join("\n\n---\n\n");
				return answered(
					`${working ? "Working now." : "Idle."}\n\n${said || "It gave no answer in these entries."}`,
				);
			},
		}),
	);
}

function memoryTools(hub: () => Hub): HarnessTool[] {
	const name = str({ min: 1, max: 100, pattern: "^[A-Za-z0-9][A-Za-z0-9._ -]*\\.md$" });
	return [
		direct(
			defineTool({
				name: "remember",
				description:
					"Adds a note to the project's memory: a requirement, a decision, a pitfall, how the user wants things done. It goes " +
					`to ${MEMORY_INDEX}, which every agent of the project reads at each start, or to \`name\` for detail few need.`,
				parameters: obj({ note: str({ min: 1, max: 4_000 }), name: opt(name) }),
				structuredOutputSchema: obj({}),
				execute: async ({ note, name: file = MEMORY_INDEX }, _api, context) => {
					await chord((ctx) => hub().addMemory({ name: file, note }, ctx), context);
					return answered(DONE);
				},
			}),
		),
		direct(
			defineTool({
				name: "write_memory",
				description:
					"Replaces a file of the project's memory whole, to correct it, tidy it or forget something: read it first. An " +
					`empty \`text\` removes any file but ${MEMORY_INDEX}.`,
				parameters: obj({ name, text: str({ max: 200_000 }) }),
				structuredOutputSchema: obj({}),
				execute: async (args, _api, context) => {
					await chord(
						(ctx) =>
							args.text.trim() === "" && args.name !== MEMORY_INDEX
								? hub().removeMemory({ name: args.name }, ctx)
								: hub().writeMemory(args, ctx),
						context,
					);
					return answered(DONE);
				},
			}),
		),
		direct(
			defineTool({
				name: "read_memory",
				description: "Reads a file of the project's memory.",
				parameters: obj({ name }),
				structuredOutputSchema: str(),
				replay: "safe",
				execute: async ({ name: wanted }) => {
					const file = hub().memory.value.find((one) => one.name === wanted);
					if (file === undefined) throw new Error(`There is no memory file ${wanted}.`);
					return answered(file.text);
				},
			}),
		),
	];
}
