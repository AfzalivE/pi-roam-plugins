// What a project's tools and news look like in a conversation, and the forms of its requests. Outside of the project's
// page (the Coding app, the Inbox) they say the same and offer nothing that needs the page.

import { Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, Checkbox, Chip, Input } from "@earendil-works/elanor-react";
import { checkValue, type JsonObject, obj, SessionId, type Static } from "@earendil-works/pi-roam/v1";
import {
	ArrowDownwardIcon,
	CheckIcon,
	ErrorLine,
	ForumIcon,
	type RequestFormProps,
	SubdirectoryArrowRightIcon,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { EntryRendererProps, ItemCall, ToolCall } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { FileCards } from "./context-tab.tsx";
import { type Crossing, type Question, SetupArgs, SuggestArgs, type ThreadNewsData } from "./contract.ts";
import { cronWords } from "./cron.ts";
import { messages } from "./messages.ts";
import { type Thread, useProjectPage } from "./model.ts";
import styles from "./projects.module.css";
import { StateDot, Steps, ThreadLine } from "./threads-tab.tsx";

/** A thread as the conversation links it: its name, where it stands, its steps. */
export function ThreadChip({ session, title }: { readonly session: string | undefined; readonly title: string }) {
	const { t } = useMessages(messages);
	const page = useProjectPage();
	const thread = page?.model.threads.find((one) => one.session === session);
	if (page === undefined || thread === undefined)
		return (
			<span className={styles.chip}>
				<ForumIcon /> {title}
			</span>
		);
	const { steps } = thread.row;
	const done = steps.filter((step) => step.done).length;
	return (
		<button
			className={styles.chip}
			data-projects-chip={thread.session}
			onClick={() => page.openThread(thread.session)}
			type="button"
		>
			<StateDot thread={thread} />
			<span>{thread.name}</span>
			{steps.length === 0 ? null : (
				<span className={styles.muted}>
					{done === steps.length
						? t("stepsDone", done)
						: t("stepOf", Math.min(done + 1, steps.length), steps.length)}
				</span>
			)}
		</button>
	);
}

const Started = obj({ session: SessionId });

/** A call's arguments; none while they stream in or were kept only cut. */
const argsOf = ({ args }: ItemCall | ToolCall): JsonObject => (args.kind === "object" ? args.value : {});

/** `start_thread`'s card: the thread it started. */
export function StartCard({ call }: { readonly call: ItemCall }) {
	const { t } = useMessages(messages);
	const title = String(argsOf(call).title ?? t("thread"));
	const page = useProjectPage();
	const session = startedOf(call.output) ?? page?.model.threads.find(({ name }) => name === title)?.session;
	return <ThreadChip session={session} title={title} />;
}

function startedOf(output: string | undefined): string | undefined {
	try {
		const value: unknown = JSON.parse(output ?? "");
		return checkValue(Started, value) === undefined ? (value as Static<typeof Started>).session : undefined;
	} catch {
		return undefined;
	}
}

/** `suggest_threads`' card: each starts with a click, or all at once. */
export function SuggestCard({ call }: { readonly call: ToolCall | ItemCall }) {
	const { t } = useMessages(messages);
	const page = useProjectPage();
	const action = useAction(page?.model.hub);
	const args =
		checkValue(SuggestArgs, argsOf(call)) === undefined ? (argsOf(call) as unknown as SuggestArgs) : undefined;
	if (args === undefined) return null;
	const names = new Set(page?.model.threads.map(({ name }) => name));
	const left = args.threads.filter(({ title }) => !names.has(title));
	const steer = page === undefined || page.model.settings.paused ? undefined : page.model.hub.can.steer;
	const start = (threads: typeof args.threads) =>
		void action.run(async (ctx) => {
			for (const { title, task } of threads) await steer!.start({ title, task }, ctx);
		});
	return (
		<section className={styles.card} data-projects-suggest="">
			<h3 className={styles.cardTitle}>
				<ForumIcon /> {t("suggested")}
			</h3>
			{args.threads.map((thread) => (
				<div className={styles.suggestion} data-started={names.has(thread.title) || undefined} key={thread.title}>
					<div className={styles.grow}>
						<strong>{thread.title}</strong>
						<p className={styles.muted}>{thread.summary}</p>
					</div>
					{names.has(thread.title) ? (
						<span aria-label={t("started")} role="img">
							<CheckIcon />
						</span>
					) : steer === undefined ? null : (
						<Button
							aria-label={t("startNamed", thread.title)}
							density="compact"
							disabled={action.pending}
							hierarchy="tertiary"
							onClick={() => start([thread])}
						>
							<SubdirectoryArrowRightIcon />
						</Button>
					)}
				</div>
			))}
			<ErrorLine text={action.error} />
			{left.length < 2 || steer === undefined ? null : (
				<div className={styles.actions}>
					<Button hierarchy="secondary" onClick={() => start(left)} pending={action.pending}>
						{t("startAll", left.length)}
					</Button>
				</div>
			)}
		</section>
	);
}

/** `recommend_setup`'s card: what to add, each ticked, applied together. */
export function SetupCard({ call }: { readonly call: ToolCall | ItemCall }) {
	const { t } = useMessages(messages);
	const page = useProjectPage();
	const action = useAction(page?.model.hub);
	const [off, setOff] = useState<ReadonlySet<string>>(new Set());
	const args = checkValue(SetupArgs, argsOf(call)) === undefined ? (argsOf(call) as unknown as SetupArgs) : undefined;
	if (args === undefined) return null;
	const settings = page?.model.settings;
	const schedules = page?.model.hub.data.schedules ?? [];
	const rows = [
		...(args.folders ?? []).map(({ folder, why }) => ({
			key: `folder:${folder}`,
			title: folder,
			text: why,
			done: settings?.folders.includes(folder) ?? false,
			apply: (ctx: Parameters<Parameters<typeof action.run>[0]>[0]) =>
				page!.model.hub.can.edit!.addFolder({ folder }, ctx),
		})),
		...(args.schedules ?? []).map(({ why, ...draft }) => ({
			key: `schedule:${draft.name}`,
			title: `${draft.name} · ${cronWords(draft.cron)}`,
			text: why ?? draft.task,
			done: schedules.some(({ name }) => name === draft.name),
			apply: (ctx: Parameters<Parameters<typeof action.run>[0]>[0]) =>
				page!.model.hub.can.steer!.addSchedule(draft, ctx),
		})),
		...(args.instructions === undefined
			? []
			: [
					{
						key: "instructions",
						title: t("instructions"),
						text: args.instructions,
						done: settings?.instructions === args.instructions,
						apply: (ctx: Parameters<Parameters<typeof action.run>[0]>[0]) =>
							page!.model.hub.can.edit!.set({ instructions: args.instructions! }, ctx),
					},
				]),
	];
	const may = page?.model.hub.can.edit !== undefined;
	const wanted = rows.filter(({ key, done }) => !done && !off.has(key));
	return (
		<section className={styles.card} data-projects-setup="">
			<h3 className={styles.cardTitle}>{t("setup")}</h3>
			{rows.map((row) => (
				<div className={styles.suggestion} data-started={row.done || undefined} key={row.key}>
					{row.done || !may ? (
						row.done ? (
							<CheckIcon />
						) : null
					) : (
						<Checkbox.Root
							aria-label={row.title}
							checked={!off.has(row.key)}
							onCheckedChange={(on) => {
								const next = new Set(off);
								if (on) next.delete(row.key);
								else next.add(row.key);
								setOff(next);
							}}
						>
							<Checkbox.Indicator />
						</Checkbox.Root>
					)}
					<div className={styles.grow}>
						<strong>{row.title}</strong>
						<p className={styles.clamped}>{row.text}</p>
					</div>
				</div>
			))}
			<ErrorLine text={action.error} />
			{!may || rows.every(({ done }) => done) ? null : (
				<div className={styles.actions}>
					<Button
						disabled={wanted.length === 0}
						onClick={() =>
							void action.run(async (ctx) => {
								for (const { apply } of wanted) await apply(ctx);
							})
						}
						pending={action.pending}
					>
						{t("updateSetup")}
					</Button>
				</div>
			)}
		</section>
	);
}

const NEWS_WORDS = {
	done: "newsDone",
	failed: "newsFailed",
	asks: "newsAsks",
	started: "newsStarted",
	checks: "newsChecks",
	review: "newsReview",
	merged: "newsMerged",
} as const;

/** A thread's news in the coordinator's conversation: the thread, and its words folded past a few lines. */
export function News({ entry }: EntryRendererProps<ThreadNewsData>) {
	const { t } = useMessages(messages);
	const page = useProjectPage();
	const { session, title, outcome, text, files } = entry.data;
	const [open, setOpen] = useState(false);
	const long = text.length > 400 || text.split("\n").length > 6;
	return (
		<div className={styles.news} data-projects-news={outcome}>
			<div className={styles.newsHead}>
				<ThreadChip session={session} title={title} />
				<span className={styles.muted}>{t(NEWS_WORDS[outcome])}</span>
			</div>
			{text === "" ? null : (
				<div className={open || !long ? undefined : styles.folded}>
					<Markdown text={text} />
				</div>
			)}
			{long ? (
				<Button
					density="compact"
					hierarchy="tertiary"
					iconEnd={open ? undefined : <ArrowDownwardIcon />}
					onClick={() => setOpen(!open)}
				>
					{t(open ? "less" : "more")}
				</Button>
			) : null}
			{page === undefined ? null : <FileCards files={files} onOpen={page.openFile} session={session as SessionId} />}
		</div>
	);
}

/** A thread's first input: its title, the task it was given folded under it. */
export function Brief({ entry }: EntryRendererProps<{ readonly title: string; readonly task: string }>) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.brief}>
			<strong>{entry.data.title}</strong>
			<details>
				<summary>{t("theTask")}</summary>
				<Markdown text={entry.data.task} />
			</details>
		</div>
	);
}

export function NoteEntry({ entry }: EntryRendererProps<{ readonly title: string; readonly text: string }>) {
	return (
		<div className={styles.brief}>
			<strong>{entry.data.title}</strong>
			<Markdown text={entry.data.text} />
		</div>
	);
}

/** The thread's own card atop its conversation in the pane: its plan and its files. */
export function ThreadHead({ thread }: { readonly thread: Thread }) {
	const page = useProjectPage();
	if (thread.row.steps.length === 0 && thread.row.files.length === 0 && thread.row.pull === null) return null;
	return (
		<div className={styles.threadHead}>
			<ThreadLine thread={thread} />
			{thread.row.pull === null ? null : (
				<a href={thread.row.pull.url} rel="noopener noreferrer" target="_blank">
					{thread.row.pull.title}
				</a>
			)}
			<Steps thread={thread} />
			{page === undefined ? null : (
				<FileCards files={thread.row.files} onOpen={page.openFile} session={thread.session} />
			)}
		</div>
	);
}

type QuestionProps = RequestFormProps<Static<typeof Question.input>, Static<typeof Question.answer>>;

/** A thread's question: its options, or the person's own words. */
export function QuestionForm({ input, mine, canAnswer, pending, answer, decline, status }: QuestionProps) {
	const { t } = useMessages(messages);
	const [own, setOwn] = useState("");
	const said = mine?.text;
	const open = status === "open" && canAnswer;
	const letters = "ABCDEFGH";
	return (
		<div className={styles.question} data-projects-question="">
			{input.options.map((option, index) => (
				<button
					aria-pressed={said === option.label}
					className={styles.option}
					disabled={!open || pending}
					key={option.label}
					onClick={() => void answer({ text: option.label })}
					type="button"
				>
					<span className={styles.letter}>{letters[index]}</span>
					<span className={styles.grow}>
						<strong>{option.label}</strong>{" "}
						{option.recommended ? (
							<Chip.Root density="compact" variant="soft">
								<Chip.Label>{t("recommended")}</Chip.Label>
							</Chip.Root>
						) : null}
						{option.detail === undefined ? null : <span className={styles.optionDetail}>{option.detail}</span>}
					</span>
					{said === option.label ? <CheckIcon /> : null}
				</button>
			))}
			{open ? (
				<form
					className={styles.ownAnswer}
					onSubmit={(event) => {
						event.preventDefault();
						if (own.trim() !== "") void answer({ text: own.trim() });
					}}
				>
					<Input aria-label={t("ownAnswer")} onValueChange={setOwn} placeholder={t("ownAnswer")} value={own} />
					<Button disabled={own.trim() === ""} hierarchy="secondary" pending={pending} type="submit">
						{t("send")}
					</Button>
					<Button disabled={pending} hierarchy="tertiary" onClick={() => void decline()}>
						{t("decline")}
					</Button>
				</form>
			) : null}
		</div>
	);
}

type CrossingProps = RequestFormProps<Static<typeof Crossing.input>, Static<typeof Crossing.answer>>;

export function CrossingForm({ canAnswer, pending, answer, status }: CrossingProps) {
	const { t } = useMessages(messages);
	if (status !== "open" || !canAnswer) return null;
	return (
		<div className={styles.actions}>
			<Button disabled={pending} hierarchy="tertiary" onClick={() => void answer({ allow: "deny" })}>
				{t("deny")}
			</Button>
			<Button disabled={pending} hierarchy="secondary" onClick={() => void answer({ allow: "always" })}>
				{t("allowAlways")}
			</Button>
			<Button disabled={pending} onClick={() => void answer({ allow: "once" })}>
				{t("allowOnce")}
			</Button>
		</div>
	);
}
