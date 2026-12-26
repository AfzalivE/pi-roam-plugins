// The pane's Threads: every thread by where it stands, searched, grouped and sorted as the person likes, several
// resolved at once.
import { Button, Checkbox, Chip, IconButton, Search } from "@earendil-works/elanor-react";
import { arr, bool, obj, oneOf, type SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import {
	CheckIcon,
	ErrorLine,
	ExpandMoreIcon,
	KeepIcon,
	Menu,
	MoreHorizIcon,
	plugin,
	useAction,
	useMessages,
	usePageSlot,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useMemo, useState } from "react";
import { messages } from "./messages.ts";
import type { ProjectModel, Thread } from "./model.ts";
import styles from "./projects.module.css";
import { GROUPS, type Group } from "./state.ts";
import { ThreadMenu } from "./thread-menu.tsx";

const View = obj({
	group: oneOf("status", "date", "none"),
	sort: oneOf("activity", "name", "made"),
	steps: bool(),
	folded: arr(str()),
});
type View = Static<typeof View>;
/** How the person has the list, on this device, for every project. */
const ViewSlot = plugin("afzal.projects").pageSlot<View>("threads-view", {
	initial: { group: "status", sort: "activity", steps: false, folded: ["resolved"] },
	stored: { version: 1, schema: View },
});

type Shown = { readonly key: string; readonly title: string; readonly threads: readonly Thread[] };

export function ThreadsTab({
	model,
	onOpen,
}: {
	readonly model: ProjectModel;
	readonly onOpen: (session: SessionId) => void;
}) {
	const { t, locale } = useMessages(messages);
	const [view, setView] = usePageSlot(ViewSlot);
	const [query, setQuery] = useState("");
	const [picked, setPicked] = useState<ReadonlySet<SessionId>>(new Set());
	const action = useAction(model.hub);
	const steer = model.hub.can.steer;
	const groups = useMemo((): readonly Shown[] => {
		const wanted = query.trim().toLowerCase();
		const found = model.threads.filter(({ name, row }) => `${name}\n${row.status}`.toLowerCase().includes(wanted));
		const sorted = [...found].sort((a, b) =>
			a.row.pinned !== b.row.pinned
				? a.row.pinned
					? -1
					: 1
				: view.sort === "name"
					? a.name.localeCompare(b.name, locale)
					: view.sort === "made"
						? b.row.startedAt - a.row.startedAt
						: b.touchedAt - a.touchedAt,
		);
		if (view.group === "none") return [{ key: "all", title: t("allThreads"), threads: sorted }];
		if (view.group === "status")
			return GROUPS.map((group) => ({
				key: group,
				title: t(GROUP_WORDS[group]),
				threads: sorted.filter((thread) => thread.group === group),
			})).filter(({ threads }) => threads.length > 0);
		const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
		const byDay = new Map<string, Thread[]>();
		for (const thread of sorted) {
			const day = format.format(view.sort === "made" ? thread.row.startedAt : thread.touchedAt);
			byDay.set(day, [...(byDay.get(day) ?? []), thread]);
		}
		return [...byDay].map(([title, threads]) => ({ key: title, title, threads }));
	}, [model.threads, query, view.group, view.sort, locale, t]);
	const toggle = (key: string) =>
		setView((now) => ({
			...now,
			folded: now.folded.includes(key) ? now.folded.filter((one) => one !== key) : [...now.folded, key],
		}));
	const chosen = model.threads.filter(({ session }) => picked.has(session));
	const resolve = async () => {
		const sessions = chosen.map(({ session }) => session);
		const result = await action.run((ctx) => steer!.mark({ sessions, resolved: true }, ctx));
		if (result.kind === "done") setPicked(new Set());
	};
	return (
		<div className={styles.tab} data-projects-threads="">
			<div className={styles.toolbar}>
				<Search
					aria-label={t("searchThreads")}
					density="compact"
					onChange={(event) => setQuery(event.currentTarget.value)}
					placeholder={t("searchThreads")}
					rootClassName={styles.grow}
					value={query}
				/>
				<ViewMenu onChange={(change) => setView((now) => ({ ...now, ...change }))} view={view} />
			</div>
			<ErrorLine text={action.error} />
			<div className={styles.scroll}>
				{model.threads.length === 0 ? (
					<p className={styles.empty}>{t("noThreads")}</p>
				) : groups.length === 0 || groups.every(({ threads }) => threads.length === 0) ? (
					<p className={styles.empty}>{t("noneFound")}</p>
				) : null}
				{groups.map(({ key, title, threads }) => {
					const open = query !== "" || !view.folded.includes(key);
					return (
						<section data-projects-group={key} key={key}>
							<Button
								aria-expanded={open}
								className={styles.groupHead}
								density="compact"
								hierarchy="tertiary"
								iconEnd={<ExpandMoreIcon />}
								onClick={() => toggle(key)}
							>
								{title} · {threads.length}
							</Button>
							{open
								? threads.map((thread) => (
										<div
											className={styles.thread}
											data-group={thread.group}
											data-projects-thread={thread.session}
											key={thread.session}
										>
											{steer === undefined ? (
												<StateDot thread={thread} />
											) : (
												<span className={styles.pick} data-picking={picked.size > 0 || undefined}>
													<StateDot thread={thread} />
													<span className={styles.pickBox}>
														<Checkbox.Root
															aria-label={t("selectThread", thread.name)}
															checked={picked.has(thread.session)}
															onCheckedChange={(on) => {
																const next = new Set(picked);
																if (on) next.add(thread.session);
																else next.delete(thread.session);
																setPicked(next);
															}}
														>
															<Checkbox.Indicator />
														</Checkbox.Root>
													</span>
												</span>
											)}
											<button
												className={styles.threadOpen}
												onClick={() => onOpen(thread.session)}
												type="button"
											>
												<span className={styles.threadName} data-unread={thread.row.unread || undefined}>
													{thread.row.pinned ? <KeepIcon /> : null}
													{thread.name}
												</span>
												<ThreadLine thread={thread} />
												{view.steps ? <Steps thread={thread} /> : null}
											</button>
											<TimeAgo at={thread.touchedAt as never} className={styles.time} />
											{thread.row.unread ? (
												<span className={styles.unread} role="img" aria-label={t("unread")} />
											) : null}
											<ThreadMenu model={model} thread={thread} />
										</div>
									))
								: null}
						</section>
					);
				})}
			</div>
			{chosen.length === 0 ? null : (
				<div className={styles.picked} role="toolbar">
					<span>{t("selected", chosen.length)}</span>
					<Button density="compact" iconStart={<CheckIcon />} onClick={resolve} pending={action.pending}>
						{t("resolve")}
					</Button>
					<Button density="compact" hierarchy="tertiary" onClick={() => setPicked(new Set())}>
						{t("cancel")}
					</Button>
				</div>
			)}
		</div>
	);
}

export const GROUP_WORDS = {
	review: "groupReview",
	waiting: "groupWaiting",
	working: "groupWorking",
	landing: "groupLanding",
	idle: "groupIdle",
	resolved: "groupResolved",
} as const satisfies Record<Group, string>;

export function StateDot({ thread }: { readonly thread: Thread }) {
	const { t } = useMessages(messages);
	return (
		<span aria-label={t(GROUP_WORDS[thread.group])} className={styles.dot} data-group={thread.group} role="img" />
	);
}

/** What stands under a thread's name: its question, its failure, its own words, or its pull request. */
export function ThreadLine({ thread }: { readonly thread: Thread }) {
	const { t } = useMessages(messages);
	const { row } = thread;
	const said = row.question || (thread.failure === undefined ? row.status : t("failedLine", thread.failure));
	return (
		<span className={styles.threadLine}>
			{said}
			{row.pull === null ? null : (
				<Chip.Root
					density="compact"
					semantic={
						row.pull.checks === "failed" ? "negative" : row.pull.state === "merged" ? "positive" : "neutral"
					}
					variant="soft"
				>
					<Chip.Label>{t("pull", row.pull.number, t(PULL_WORDS[pullWord(row.pull)]))}</Chip.Label>
				</Chip.Root>
			)}
		</span>
	);
}

const PULL_WORDS = {
	merged: "pullMerged",
	closed: "pullClosed",
	draft: "pullDraft",
	failed: "pullFailed",
	approved: "pullApproved",
	open: "pullOpen",
} as const;
function pullWord(pull: NonNullable<Thread["row"]["pull"]>): keyof typeof PULL_WORDS {
	if (pull.state !== "open") return pull.state;
	if (pull.checks === "failed") return "failed";
	return pull.draft ? "draft" : pull.approved ? "approved" : "open";
}

export function Steps({ thread }: { readonly thread: Thread }) {
	if (thread.row.steps.length === 0) return null;
	return (
		<ul className={styles.steps}>
			{thread.row.steps.map((step, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a plan is replaced whole and its titles may repeat
				<li data-done={step.done || undefined} key={index}>
					{step.title}
				</li>
			))}
		</ul>
	);
}

function ViewMenu({ view, onChange }: { readonly view: View; readonly onChange: (change: Partial<View>) => void }) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const item = (on: boolean, label: string, change: Partial<View>) => (
		<Menu.Item icon={on ? <CheckIcon /> : <span />} key={label} onClick={() => onChange(change)}>
			{label}
		</Menu.Item>
	);
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger
				render={
					<IconButton aria-label={t("viewOptions")} density="compact" hierarchy="tertiary">
						<MoreHorizIcon />
					</IconButton>
				}
			/>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup>
						<Menu.Group>
							<Menu.GroupLabel>{t("groupBy")}</Menu.GroupLabel>
							{item(view.group === "status", t("byStatus"), { group: "status" })}
							{item(view.group === "date", t("byDate"), { group: "date" })}
							{item(view.group === "none", t("byNone"), { group: "none" })}
						</Menu.Group>
						<Menu.Separator />
						<Menu.Group>
							<Menu.GroupLabel>{t("sortBy")}</Menu.GroupLabel>
							{item(view.sort === "activity", t("byActivity"), { sort: "activity" })}
							{item(view.sort === "name", t("byName"), { sort: "name" })}
							{item(view.sort === "made", t("byMade"), { sort: "made" })}
						</Menu.Group>
						<Menu.Separator />
						{item(view.steps, t("showSteps"), { steps: !view.steps })}
						{item(false, t("resetView"), ViewSlot.initial)}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
