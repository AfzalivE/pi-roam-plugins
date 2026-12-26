// The Review pane: Pi Roam 1.12.0's Changes pane (`pi.vcs`, `changes-pane.tsx` and the files beside it), forked. Compare
// with that version's files to take over what Pi changes there. The diffs and comments are still `Vcs`'s, shared with
// Pi's own pane. What differs: the find bar, the file list open until its bar is clicked and right of the diffs from 36rem,
// a base the reader picks, Viewed marks that last, commit and discard, and the files watched (`live.ts`).

import { Button, IconButton, SegmentedControl, Text, Tooltip } from "@earendil-works/elanor-react";
import { type Context, type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { ConversationKey, Location } from "@earendil-works/pi-roam/v1/harness";
import {
	type ChangedFile,
	type ChangedFiles,
	type Comment,
	type Revision,
	type Stack,
	Vcs,
	type VcsRange,
} from "@earendil-works/pi-roam/v1/vcs";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	ErrorLine,
	ExpandMoreIcon,
	NotAvailable,
	RefreshIcon,
	useAction,
	useErrorText,
	useHeld,
	useMe,
	useMessages,
	useWarmCodeColors,
	ViewAgendaIcon,
	ViewColumn2Icon,
} from "@earendil-works/pi-roam/v1/web";
import { useOpenCommandMenu } from "@earendil-works/pi-roam/v1/web/commands";
import { ConversationPicker, TimeAgo, useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Thread, threadsOf } from "./anchors.ts";
import { BaseChoices, loadBase, type Repo, saveBase } from "./base-picker.tsx";
import { type Review, StaleReview, ThreadCard } from "./comments.tsx";
import { CommitBox } from "./commit-box.tsx";
import { type RepoRead, ReviewRepo, type Scope } from "./contract.ts";
import { useCurrentFile } from "./current-file.ts";
import type { Layout } from "./diff-lines.tsx";
import { FileList, type ListShared } from "./file-list.tsx";
import { FileSection, LoadAll, type SectionPlace, sameRange, sectionId } from "./file-section.tsx";
import { FindBar } from "./find-bar.tsx";
import { useLive } from "./live.ts";
import { type Loaded, LoadSlots, useLoad } from "./load.ts";
import { messages } from "./messages.ts";
import { loadScope, openRepository, saveScope } from "./open.ts";
import { type Reads, readsOf } from "./reads.ts";
import styles from "./review.module.css";
import { useTurnEnds } from "./turns.ts";
import { loadViewed, saveViewed, type Viewed, viewedKey } from "./viewed.ts";

/**
 * The pane for session `session`'s view of conversation `own`: the repository of the conversation its route names
 * (else `own`), the conversation picker above it.
 */
export function ReviewPane({ session, conversation: own, route }: SidePartProps<ConversationKey | undefined>) {
	const conversation = route.value ?? own;
	const { go } = route;
	return (
		<div className={styles.changes}>
			<ConversationPicker onPick={go} session={session} value={conversation} />
			<ConversationReview conversation={conversation} session={session} />
		</div>
	);
}

/** The review of the repository conversation `conversation` of session `session` works in. */
function ConversationReview({
	session,
	conversation,
}: {
	readonly session: SessionId;
	readonly conversation: ConversationKey;
}) {
	const { t } = useMessages(messages);
	const where = useConversationLocation(session, conversation);
	switch (where.kind) {
		case "loading":
			return <Text className={styles.note}>{t("loading")}</Text>;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={where.error} />;
		case "ready":
			if (where.chosen === null) return <Text className={styles.note}>{t("nowhere")}</Text>;
			// Keyed by the session, the conversation and the place: nothing it shows leaks into another.
			return (
				<RepositoryReview
					conversation={where.key}
					key={`${session}\n${where.key}\n${where.chosen.machine}\n${where.chosen.folder}`}
					location={where.chosen}
					session={session}
				/>
			);
	}
}

/** What the pane reads of the review: its comments. */
const COMMENTS = ["comments"] as const;

const NO_READ = [] as const;

/** The review of the repository at `location` (see the file's head). */
function RepositoryReview({
	session,
	conversation,
	location,
}: {
	readonly session: SessionId;
	readonly conversation: ConversationKey;
	readonly location: Location;
}) {
	const { t } = useMessages(messages);
	// Shiki and the common grammars load while the stack does: the first diff colors on its first paint.
	useWarmCodeColors();
	const hold = useHeld(Vcs, { session }, COMMENTS);
	const repoHold = useHeld(ReviewRepo, { session }, NO_READ);
	const repo = repoHold.kind === "ready" ? repoHold.held.plain : undefined;
	const [base, setBase] = useState(() => loadBase(location));
	const turns = useTurnEnds(session, conversation);
	const [refreshes, setRefreshes] = useState(0);
	const refresh = useCallback(() => setRefreshes((count) => count + 1), []);
	const generation = turns + refreshes;
	const asked = useMemo(() => (repo === undefined ? undefined : { repo, generation, base }), [repo, generation, base]);
	const reads = readsOf(session, location);
	const read = useLoad(asked, ({ repo, base }, ctx) => openRepository(repo, reads, location, base, ctx));
	// Opened again: as it was left, until it is read anew.
	const [left] = useState(() => reads.opened.get(base ?? ""));
	const stack: Loaded<RepoRead> =
		read.kind === "loading" && left !== undefined ? { kind: "ready", value: left, stale: true } : read;
	switch (hold.kind) {
		case "loading":
			return <Text className={styles.note}>{t("loading")}</Text>;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready":
			break;
	}
	if (repoHold.kind === "unavailable") return <NotAvailable />;
	if (repoHold.kind === "failed") return <ErrorLine text={repoHold.error} />;
	if (repo === undefined) return <Text className={styles.note}>{t("loading")}</Text>;
	const onBase = (next: string | undefined) => {
		saveBase(location, next);
		setBase(next);
	};
	switch (stack.kind) {
		case "loading":
			return <Text className={styles.note}>{t("loading")}</Text>;
		case "failed":
			return (
				<div className={styles.pane}>
					<ErrorLine text={stack.error} />
					<Button hierarchy="secondary" onClick={refresh}>
						{t("refresh")}
					</Button>
				</div>
			);
		case "ready":
			break;
	}
	if (stack.value.kind === "none") return <Text className={styles.note}>{t("noRepository", location.folder)}</Text>;
	return (
		<StackView
			key={stack.value.stack.root}
			refreshing={stack.stale}
			comments={hold.held.data.comments.rows}
			generation={generation}
			location={location}
			onRefresh={refresh}
			review={hold.held.plain}
			stack={stack.value.stack}
			repo={repo}
			reads={reads}
			seen={stack.value.seen}
			goneBase={stack.value.baseGone ? base : undefined}
			onBase={onBase}
		/>
	);
}

/** A range as the reader picked it: all changes, or revisions by id (`anchor` where Shift extends from). */
type Picked =
	| { readonly kind: "all" }
	| { readonly kind: "revisions"; readonly anchor: string; readonly other: string };

const ALL: Picked = { kind: "all" };

/** What the pane shows: the uncommitted changes alone, or the branch (all changes since the base, or picked commits). */
const SCOPES: readonly Scope[] = ["uncommitted", "branch"];

/**
 * What the diffs side shows: every listed file's diff, scrolled to `jump` (a file picked in the list: `count` tells
 * one pick of it from the next), or one file's alone (a pick in a long list, or inside a new folder); each for the
 * files read at `place`. A refresh keeps the path, not the old file metadata.
 */
type Shown =
	| {
			readonly kind: "all";
			readonly place: SectionPlace;
			readonly jump: { readonly path: string; readonly count: number };
	  }
	| { readonly kind: "one"; readonly place: SectionPlace; readonly file: ChangedFile };

/** More files than this in a range: no list of every diff, a pick in the file list shows one. */
const MANY_FILES = 100;

/** More changed lines than this in a file: its diff in the list of every diff waits for a click. */
const MANY_LINES = 2000;

/**
 * A repository's review: its head over two parts, the navigator (the revisions and the file tree) and the diffs, each
 * scrolling on its own; side by side in a wide pane, else the navigator folds into a bar over the diffs.
 */
function StackView({
	refreshing,
	stack,
	location,
	review,
	comments,
	generation,
	onRefresh,
	repo,
	reads,
	seen,
	goneBase,
	onBase,
}: {
	readonly repo: Repo;
	readonly reads: Reads;
	/** What the files were as the stack was read. */
	readonly seen: string;
	/** The base asked for, where there is none of that name. */
	readonly goneBase: string | undefined;
	readonly onBase: (base: string | undefined) => void;
	readonly stack: Stack;
	readonly refreshing: boolean;
	readonly location: Location;
	readonly review: Review;
	readonly comments: readonly Comment[];
	readonly generation: number;
	readonly onRefresh: () => void;
}) {
	const { t } = useMessages(messages);
	const [picked, setPicked] = useState<Picked>(ALL);
	const [scope, setScope] = useState(loadScope);
	const [layout, setLayout] = useState<Layout>("unified");
	const repository = `${location.machine}:${stack.root}`;
	const [viewed, setViewed] = useState(() => loadViewed(repository));
	const [opened, setOpened] = useState<ReadonlyMap<string, boolean>>(NO_CHOICES);
	const [folders, setFolders] = useState<ReadonlyMap<string, boolean>>(NO_CHOICES);
	const [shown, setShown] = useState<Shown>();
	// The navigator on a narrow pane: open until the reader folds it.
	const [navigatorOpen, setNavigatorOpen] = useState(true);
	const [slots] = useState(() => new LoadSlots(PATCHES_AT_ONCE));
	const working = stack.revisions[0]?.kind === "working" ? stack.revisions[0] : undefined;
	const uncommitted = scope === "uncommitted";
	const { from, to } =
		(uncommitted ? working && { from: working.revision, to: working.revision } : rangeOf(stack.revisions, picked)) ??
		{};
	const range = useMemo(() => (from === undefined || to === undefined ? undefined : { from, to }), [from, to]);
	// The comments of this repository, as threads by file.
	const byFile = useMemo(() => threadsByFile(comments, stack), [comments, stack]);
	const place = useMemo(
		(): SectionPlace | undefined =>
			range === undefined
				? undefined
				: { at: location, machine: location.machine, root: stack.root, range, generation, seen, reads, slots },
		[location, stack.root, range, generation, seen, reads, slots],
	);
	// Keep the list and the place it came from together: the old list is for display only.
	const errorText = useErrorText();
	const files = useLoad(
		place,
		(source, ctx) => readFiles(review, repo, source, shown, errorText, ctx),
		!refreshing,
		(source) => knownFiles(source, shown),
	);
	// The other tab's changes, read while this one is looked at.
	const other = useMemo(() => {
		if (!uncommitted) return working && { from: working.revision, to: working.revision };
		return rangeOf(stack.revisions, ALL);
	}, [uncommitted, working, stack.revisions]);
	useLoad(
		files.kind === "ready" && !files.stale ? other : undefined,
		async (range, ctx) => {
			if (reads.get(range, seen) === undefined)
				reads.put(range, seen, await repo.listing({ at: location, range }, ctx));
			return true;
		},
		!refreshing,
	);
	const listing = files.kind === "ready" ? files.value : undefined;
	const changed = listing?.changed;
	const stale = refreshing || (files.kind === "ready" && files.stale);
	const many = changed !== undefined && changed.files.length > MANY_FILES;
	if (shown !== undefined && !stale && shown.place !== place) {
		setShown(listing?.retained);
	}
	const onViewed = useCallback(
		(file: ChangedFile, digest: string | undefined) =>
			setViewed((now) => {
				const next = new Map(now);
				// Again at the end where it was: the oldest marks go first.
				next.delete(viewedKey(file));
				if (digest !== undefined) next.set(viewedKey(file), digest);
				return next;
			}),
		[],
	);
	useEffect(() => saveViewed(repository, viewed), [repository, viewed]);
	const pane = useRef<HTMLDivElement>(null);
	const diffs = useRef<HTMLDivElement>(null);
	const [query, setQuery] = useState("");
	useLive(pane, seen, refreshing, (ctx) => repo.seen({ at: location }, ctx), onRefresh);
	const { current, pick: mark } = useCurrentFile(
		diffs,
		useMemo(() => ({ listing, shown }), [listing, shown]),
	);
	const discard = useCallback(
		async (file: ChangedFile, ctx: Context) => {
			const { path, previous } = file;
			try {
				await repo.discard({ at: location, path, ...(previous === undefined ? {} : { previous }), seen }, ctx);
			} finally {
				onRefresh();
			}
		},
		[repo, location, seen, onRefresh],
	);
	const onOpen = useCallback((path: string, open: boolean) => setOpened((now) => new Map(now).set(path, open)), []);
	const onFolder = useCallback((path: string, open: boolean) => setFolders((now) => new Map(now).set(path, open)), []);
	const onPick = useCallback(
		(file: ChangedFile, listed: boolean) => {
			if (place === undefined || stale) return;
			mark(file.path);
			setOpened((now) => new Map(now).set(file.path, true));
			setShown((now) =>
				listed && !many
					? {
							kind: "all",
							place,
							jump: { path: file.path, count: (now?.kind === "all" ? now.jump.count : 0) + 1 },
						}
					: { kind: "one", place, file },
			);
		},
		[place, stale, many, mark],
	);
	const onScope = (next: Scope) => {
		setScope(next);
		saveScope(next);
	};
	const pick = useCallback(
		(revision: string, extend: boolean) =>
			setPicked((now) =>
				extend && now.kind === "revisions"
					? { kind: "revisions", anchor: now.anchor, other: revision }
					: { kind: "revisions", anchor: revision, other: revision },
			),
		[],
	);
	const onDiscard = uncommitted ? discard : undefined;
	const list = useMemo(
		(): ListShared | undefined =>
			listing === undefined
				? undefined
				: {
						place: listing.place,
						branch: listing.branch,
						stale,
						review,
						byFile,
						viewed,
						onViewed,
						current,
						onDiscard,
						folders,
						onFolder,
						onPick,
					},
		[listing, stale, review, byFile, viewed, onViewed, current, onDiscard, folders, onFolder, onPick],
	);
	return (
		<div className={styles.pane} data-review-pane="" ref={pane}>
			<div className={styles.split}>
				<nav aria-label={t("files")} className={styles.navigator} data-open={navigatorOpen || undefined}>
					<button
						aria-expanded={navigatorOpen}
						className={styles.navigatorBar}
						data-review-navigator=""
						onClick={() => setNavigatorOpen(!navigatorOpen)}
						type="button"
					>
						{navigatorOpen ? <ExpandMoreIcon /> : <ChevronRightIcon />}
						<Summary changed={changed} />
					</button>
					<div className={styles.navigatorSummary}>
						<Summary changed={changed} />
					</div>
					<div className={styles.navigatorBody}>
						<ScopeRow at={location} onBase={onBase} onScope={onScope} repo={repo} scope={scope} stack={stack} />
						<div className={styles.lists}>
							{uncommitted ? null : (
								<Revisions
									onAll={() => setPicked(ALL)}
									onPick={pick}
									picked={picked}
									range={range}
									stack={stack}
								/>
							)}
							{changed !== undefined && list !== undefined ? (
								<div
									data-stale={stale ? "" : undefined}
									aria-disabled={stale || undefined}
									data-review-file-list=""
								>
									<FileList changed={changed} listed shared={list} />
									{changed.cut ? <Text className={styles.note}>{t("filesCut")}</Text> : null}
								</div>
							) : null}
						</div>
						{uncommitted ? (
							<CommitBox
								at={location}
								clean={working === undefined}
								onDone={onRefresh}
								repo={repo}
								seen={seen}
							/>
						) : null}
					</div>
				</nav>
				<div className={styles.main}>
					<Head
						comments={comments}
						goneBase={goneBase}
						layout={layout}
						onLayout={setLayout}
						onRefresh={onRefresh}
						review={review}
						scope={scope}
						stack={stack}
					/>
					<FindBar diffs={diffs} onQuery={setQuery} query={query} />
					<div
						className={styles.diffs}
						data-review-diffs=""
						ref={diffs}
						inert={listing !== undefined && range !== undefined && !sameRange(listing.place.range, range)}
					>
						{range === undefined ? (
							<Text className={styles.note}>{t(uncommitted ? "noUncommitted" : "noBranchChanges")}</Text>
						) : null}
						{range !== undefined && files.kind === "loading" ? (
							<Text className={styles.note}>{t("loading")}</Text>
						) : null}
						{files.kind === "failed" ? <ErrorLine text={files.error} /> : null}
						{listing !== undefined ? (
							<LoadAll value={query !== ""}>
								<Diffs
									byFile={byFile}
									changed={listing.changed}
									layout={layout}
									many={many}
									onAll={() => setShown(undefined)}
									onOpen={onOpen}
									onViewed={onViewed}
									opened={opened}
									place={listing.place}
									review={review}
									shown={shown}
									stale={stale}
									viewed={viewed}
								/>
							</LoadAll>
						) : null}
					</div>
				</div>
			</div>
		</div>
	);
}

/** A range's files as the pane shows them (`branch`: the new folders' read with them), and the pick kept among them. */
type Read = {
	readonly place: SectionPlace;
	readonly changed: ChangedFiles;
	readonly branch: ReadonlyMap<string, Loaded<ChangedFiles>>;
	readonly retained: Shown | undefined;
};

/** The files where they were read before; none where the pick is in a new folder, which has to be asked. */
function knownFiles(place: SectionPlace, shown: Shown | undefined): Read | undefined {
	const changed = place.reads.get(place.range, place.seen)?.files;
	if (changed === undefined) return undefined;
	const nothing = { place, changed, branch: NO_FOLDERS, retained: undefined };
	if (shown === undefined || !sameRange(shown.place.range, place.range)) return nothing;
	const path = shown.kind === "one" ? shown.file.path : shown.jump.path;
	if (changed.folders.some((folder) => path.startsWith(`${folder.path}/`))) return undefined;
	const file = changed.files.find((each) => each.path === path);
	if (file === undefined) return nothing;
	const listed = shown.kind === "all" && changed.files.length <= MANY_FILES;
	return { ...nothing, retained: listed ? { ...shown, place } : { kind: "one", file, place } };
}

const NO_FOLDERS: Read["branch"] = new Map();

/**
 * On a refresh of the same range, find the picked file by path. Follow only its branch of
 * the lazy tree (even if now closed); an open folder uses the same answer in the file list.
 */
async function readFiles(
	review: Review,
	repo: Repo,
	place: SectionPlace,
	shown: Shown | undefined,
	errorText: ReturnType<typeof useErrorText>,
	ctx: Context,
): Promise<Read> {
	const { at, range, seen, reads } = place;
	const { files: changed } = reads.get(range, seen) ?? reads.put(range, seen, await repo.listing({ at, range }, ctx));
	const branch = new Map<string, Loaded<ChangedFiles>>();
	let retained: Shown | undefined;
	if (shown && sameRange(shown.place.range, range)) {
		const path = shown.kind === "one" ? shown.file.path : shown.jump.path;
		let within = changed;
		for (;;) {
			// machine-paths: the repository's own slash-separated paths.
			const folder = within.folders.find((folder) => path.startsWith(`${folder.path}/`));
			if (!folder) break;
			try {
				within = await review.files({ at, range, folder: folder.path }, ctx);
				branch.set(folder.path, { kind: "ready", value: within, stale: false });
			} catch (error) {
				ctx.abortSignal?.throwIfAborted();
				// A folder failure belongs in its row, not in place of the whole range.
				branch.set(folder.path, { kind: "failed", error: errorText(error) });
				return { place, changed, branch, retained: undefined };
			}
		}
		const file = within.files.find((file) => file.path === path);
		if (file)
			retained =
				shown.kind === "all" && changed.files.length <= MANY_FILES && within === changed
					? { ...shown, place }
					: { kind: "one", file, place };
	}
	return { place, changed, branch, retained };
}

const NO_CHOICES: ReadonlyMap<string, boolean> = new Map();

/**
 * How many patches a pane asks for at once. Many at once (a refresh of every file read) would send the page more than
 * it reads while it draws them, and the server cuts a connection that far behind.
 */
const PATCHES_AT_ONCE = 4;

const NO_THREADS: readonly Thread[] = [];

/** What the reader does to scroll: any of it ends a jump's hold on its file. */
const READER_SCROLLS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** The list's head: how many files changed (a new folder's counted whole), lines added and removed. */
function Summary({ changed }: { readonly changed: ChangedFiles | undefined }) {
	const { t } = useMessages(messages);
	let count = 0;
	let additions = 0;
	let deletions = 0;
	for (const file of changed?.files ?? []) {
		count++;
		additions += file.additions;
		deletions += file.deletions;
	}
	for (const folder of changed?.folders ?? []) count += folder.files;
	return (
		<>
			<span className={styles.title}>{t("changesTitle")}</span>
			<span className={styles.chip}>{t("filesChip", count)}</span>
			<span className={styles.counts}>
				<span className={styles.added}>{`+${additions}`}</span>
				<span className={styles.removed}>{`−${deletions}`}</span>
			</span>
		</>
	);
}

/**
 * The diffs side: one file's diff (picked in a long list or inside a new folder), else every listed file's in path
 * order, each open unless the reader closed it or it changed too many lines, scrolled to the file picked last; with
 * too many files for that, a line asking for a pick. The comments on files not in the range close it.
 */
function Diffs({
	changed,
	shown,
	many,
	place,
	review,
	layout,
	byFile,
	viewed,
	onViewed,
	opened,
	onOpen,
	onAll,
	stale,
}: {
	readonly changed: ChangedFiles;
	readonly shown: Shown | undefined;
	readonly many: boolean;
	readonly place: SectionPlace;
	readonly review: Review;
	readonly layout: Layout;
	readonly byFile: ReadonlyMap<string, readonly Thread[]>;
	readonly viewed: Viewed;
	readonly onViewed: (file: ChangedFile, digest: string | undefined) => void;
	readonly opened: ReadonlyMap<string, boolean>;
	readonly onOpen: (path: string, open: boolean) => void;
	readonly onAll: () => void;
	readonly stale: boolean;
}) {
	const { t } = useMessages(messages);
	const jump = shown?.kind === "all" ? shown.jump : undefined;
	const list = useRef<HTMLDivElement>(null);
	// A jump keeps its file at the top while the diffs around it load and grow (the browser's scroll anchoring keeps
	// none of them in place here), until the reader scrolls themselves.
	useEffect(() => {
		const content = list.current;
		const scroller = content?.parentElement;
		const target = jump === undefined ? null : document.getElementById(sectionId(jump.path));
		if (content === null || scroller == null || target === null) return;
		const place = () => target.scrollIntoView({ block: "start" });
		const observer = new ResizeObserver(place);
		const release = () => observer.disconnect();
		place();
		observer.observe(content);
		for (const type of READER_SCROLLS) scroller.addEventListener(type, release, { passive: true });
		return () => {
			observer.disconnect();
			for (const type of READER_SCROLLS) scroller.removeEventListener(type, release);
		};
	}, [jump]);
	const elsewhere = useMemo(() => {
		const paths = new Set(changed.files.map((file) => file.path));
		// A thread in a new folder is in this range: its file shows once picked in the list.
		// machine-paths: a repository's own `/`-separated path (git's form on every system), never a machine's.
		const folders = changed.folders.map((folder) => `${folder.path}/`);
		return [...byFile]
			.filter(([path]) => !paths.has(path) && !folders.some((folder) => path.startsWith(folder)))
			.flatMap(([, threads]) => threads);
	}, [byFile, changed]);
	// Keep a picked section in the same keyed list when a refresh crosses the file limit.
	const one = shown?.kind === "one";
	const files = one ? [shown.file] : many ? [] : changed.files;
	const section = (file: ChangedFile, index: number) => (
		<FileSection
			first={index < FIRST_FILES}
			file={file}
			key={file.path}
			layout={layout}
			onOpen={onOpen}
			onViewed={onViewed}
			opened={opened.get(file.path) ?? (one || file.additions + file.deletions <= MANY_LINES)}
			stale={stale}
			place={place}
			review={review}
			threads={byFile.get(file.path) ?? NO_THREADS}
			viewed={viewed.get(viewedKey(file))}
		/>
	);
	return (
		<div className={styles.files} data-stale={stale || undefined} ref={list}>
			{one && !many && changed.files.length > 0 ? (
				<Button
					className={styles.allFiles}
					data-review-all-files=""
					disabled={stale}
					density="compact"
					hierarchy="tertiary"
					iconStart={<ChevronLeftIcon />}
					onClick={onAll}
				>
					{t("allFiles")}
				</Button>
			) : null}
			{!one && many ? <Text className={styles.note}>{t("manyFiles")}</Text> : null}
			{changed.files.length === 0 && changed.folders.length === 0 ? (
				<Text className={styles.note}>{t("noChanges")}</Text>
			) : null}
			{files.map(section)}
			{!one && !many && changed.folders.length > 0 ? (
				<Text className={styles.note}>{t("foldersInList")}</Text>
			) : null}
			{elsewhere.length > 0 ? (
				<section className={styles.elsewhere} data-review-elsewhere="">
					<Text className={styles.sectionTitle}>{t("elsewhere")}</Text>
					<StaleReview value={stale}>
						{elsewhere.map((thread) => (
							<ThreadCard apart="elsewhere" key={thread.start.comment} review={review} thread={thread} />
						))}
					</StaleReview>
				</section>
			) : null}
		</div>
	);
}

/** The diffs' head: what is compared, Send, the layout, Refresh. */
function Head({
	stack,
	review,
	comments,
	layout,
	onLayout,
	onRefresh,
	goneBase,
	scope,
}: {
	readonly scope: Scope;
	readonly goneBase: string | undefined;
	readonly stack: Stack;
	readonly review: Review;
	readonly comments: readonly Comment[];
	readonly layout: Layout;
	readonly onLayout: (layout: Layout) => void;
	readonly onRefresh: () => void;
}) {
	const { t } = useMessages(messages);
	const me = useMe();
	const action = useAction(review);
	const drafts = comments.filter(
		(comment) =>
			comment.state === "draft" &&
			comment.author.kind === "person" &&
			me?.kind === "person" &&
			comment.author.person === me.person,
	).length;
	const branch = stack.branch === "" ? t("detached") : stack.branch;
	const compared = scope === "branch" && stack.base !== null ? t("versus", branch, stack.base.name) : branch;
	return (
		<header className={styles.head}>
			<div className={styles.headLine}>
				<span className={styles.title} data-review-branch="" title={compared}>
					{compared}
				</span>
				<div className={styles.headTools}>
					<SegmentedControl.Root<Layout>
						aria-label={t("layout")}
						density="compact"
						value={[layout]}
						onValueChange={([next]) => {
							if (next !== undefined) onLayout(next);
						}}
					>
						{(["unified", "split"] as const).map((each) => (
							<Tooltip.Root key={each}>
								<Tooltip.Trigger
									render={
										<SegmentedControl.Item
											aria-label={t(each)}
											className={styles.layoutItem}
											data-review-layout={each}
											value={each}
										/>
									}
								>
									{each === "unified" ? <ViewAgendaIcon /> : <ViewColumn2Icon />}
								</Tooltip.Trigger>
								<Tooltip.Portal>
									<Tooltip.Positioner>
										<Tooltip.Popup>{t(each)}</Tooltip.Popup>
									</Tooltip.Positioner>
								</Tooltip.Portal>
							</Tooltip.Root>
						))}
					</SegmentedControl.Root>
					<Tooltip.Root>
						<Tooltip.Trigger
							render={
								<IconButton
									aria-label={t("refresh")}
									className={styles.refresh}
									data-review-refresh=""
									hierarchy="tertiary"
									onClick={onRefresh}
								/>
							}
						>
							<RefreshIcon />
						</Tooltip.Trigger>
						<Tooltip.Portal>
							<Tooltip.Positioner>
								<Tooltip.Popup>{t("refresh")}</Tooltip.Popup>
							</Tooltip.Positioner>
						</Tooltip.Portal>
					</Tooltip.Root>
				</div>
			</div>
			{goneBase === undefined ? null : <Text className={styles.note}>{t("baseGone", goneBase)}</Text>}
			{scope === "branch" && stack.base === null ? <Text className={styles.note}>{t("noBase")}</Text> : null}
			{drafts > 0 ? (
				<div className={styles.sendLine}>
					<Text className={styles.note}>{t("sendHint")}</Text>
					<Button
						className={styles.send}
						data-review-send={drafts}
						density="compact"
						disabled={action.pending}
						onClick={() => void action.run((ctx) => review.send({ requestId: uuidv7() }, ctx))}
					>
						{t("send", drafts)}
					</Button>
				</div>
			) : null}
			<ErrorLine text={action.error} />
		</header>
	);
}

/** The switch between the uncommitted changes and the branch, and for the branch what it is compared with. */
function ScopeRow({
	scope,
	onScope,
	stack,
	at,
	repo,
	onBase,
}: {
	readonly scope: Scope;
	readonly onScope: (scope: Scope) => void;
	readonly stack: Stack;
	readonly at: Location;
	readonly repo: Repo;
	readonly onBase: (base: string | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const openMenu = useOpenCommandMenu();
	const commits = stack.revisions.filter((revision) => revision.kind === "commit").length;
	return (
		<div className={styles.scopeRow}>
			<fieldset aria-label={t("scope")} className={styles.scope}>
				{SCOPES.map((each) => (
					<button
						aria-pressed={each === scope}
						className={styles.scopeItem}
						data-review-scope={each}
						key={each}
						onClick={() => onScope(each)}
						type="button"
					>
						{each === "uncommitted" ? t("uncommitted") : t("branchScope")}
					</button>
				))}
			</fieldset>
			{scope === "uncommitted" ? null : (
				<span className={styles.compared}>
					<button
						aria-label={t("compareWith")}
						className={styles.base}
						data-review-base=""
						onClick={() =>
							openMenu?.({
								title: t("compareWith"),
								page: <BaseChoices at={at} onPick={onBase} repo={repo} />,
							})
						}
						title={t("compareWith")}
						type="button"
					>
						<span>{stack.base === null ? t("compareWith") : stack.base.name}</span>
						<ExpandMoreIcon />
					</button>
					<span className={styles.commitCount}>{`· ${t("commits", commits)}${stack.cut ? "+" : ""}`}</span>
				</span>
			)}
		</div>
	);
}

/** The files drawn at once as a range is picked: about a screen of them. */
const FIRST_FILES = 4;

/** How many commits the list shows before the reader asks for all of them. */
const FOLDED_COMMITS = 5;

/**
 * The commits to pick a range from: all changes (with what is uncommitted), then each commit, newest first, the first
 * `FOLDED_COMMITS` until the reader asks for all.
 */
function Revisions({
	stack,
	picked,
	range,
	onAll,
	onPick,
}: {
	readonly stack: Stack;
	readonly picked: Picked;
	readonly range: VcsRange | undefined;
	readonly onAll: () => void;
	readonly onPick: (revision: string, extend: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const { revisions } = stack;
	const inRange = useMemo(() => {
		if (range === undefined) return new Set<string>();
		const from = revisions.findIndex((revision) => revision.revision === range.from);
		const to = revisions.findIndex((revision) => revision.revision === range.to);
		return new Set(revisions.slice(to, from + 1).map((revision) => revision.revision));
	}, [revisions, range]);
	const [unfolded, setUnfolded] = useState(false);
	const commits = revisions.filter((revision) => revision.kind === "commit");
	const listed = unfolded ? commits : commits.slice(0, FOLDED_COMMITS);
	return (
		<nav className={styles.revisions} aria-label={t("commits", commits.length)}>
			<button
				aria-pressed={picked.kind === "all"}
				className={styles.revision}
				data-picked={picked.kind === "all" || undefined}
				data-review-all=""
				onClick={onAll}
				type="button"
			>
				<span className={styles.revisionTitle}>{t("allChanges")}</span>
				<span className={styles.revisionMeta}>
					{commits.length < revisions.length ? t("workingToo") : t("commits", commits.length)}
				</span>
			</button>
			{listed.map((revision) => (
				<RevisionRow
					key={revision.revision}
					onPick={onPick}
					picked={picked.kind === "revisions" && inRange.has(revision.revision)}
					revision={revision}
				/>
			))}
			{listed.length < commits.length ? (
				<Button
					className={styles.allCommits}
					data-review-all-commits=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => setUnfolded(true)}
				>
					{t("allCommits", commits.length)}
				</Button>
			) : null}
			{stack.cut && listed.length === commits.length ? <Text className={styles.note}>{t("stackCut")}</Text> : null}
		</nav>
	);
}

/** One commit to pick: its short id, title, author and age. */
const RevisionRow = memo(function RevisionRow({
	revision,
	picked,
	onPick,
}: {
	readonly revision: Revision;
	readonly picked: boolean;
	readonly onPick: (revision: string, extend: boolean) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<button
			aria-pressed={picked}
			className={styles.revision}
			data-picked={picked || undefined}
			data-review-revision={revision.revision}
			onClick={(event) => onPick(revision.revision, event.shiftKey)}
			title={`${revision.title}\n${revision.author}\n\n${t("pickHint")}`}
			type="button"
		>
			<code className={styles.sha}>{revision.short}</code>
			<span className={styles.revisionTitle}>{revision.title}</span>
			<span className={styles.revisionMeta}>
				<TimeAgo at={revision.at} />
			</span>
		</button>
	);
});

/** The range `picked` names in `revisions` (all of them for `all`, or a pick no longer there); none without any. */
function rangeOf(revisions: readonly Revision[], picked: Picked): VcsRange | undefined {
	const newest = revisions[0];
	const oldest = revisions.at(-1);
	if (newest === undefined || oldest === undefined) return undefined;
	if (picked.kind === "revisions") {
		const a = revisions.findIndex((revision) => revision.revision === picked.anchor);
		const b = revisions.findIndex((revision) => revision.revision === picked.other);
		// Newest first: the larger index is the older end.
		if (a !== -1 && b !== -1)
			return { from: revisions[Math.max(a, b)]!.revision, to: revisions[Math.min(a, b)]!.revision };
	}
	return { from: oldest.revision, to: newest.revision };
}

/** The threads of `stack`'s repository, by file. */
function threadsByFile(comments: readonly Comment[], stack: Stack): ReadonlyMap<string, readonly Thread[]> {
	const byFile = new Map<string, Thread[]>();
	const here = comments.filter((comment) => comment.anchor.root === stack.root);
	for (const thread of threadsOf(here)) {
		const list = byFile.get(thread.start.anchor.path) ?? [];
		list.push(thread);
		byFile.set(thread.start.anchor.path, list);
	}
	return byFile;
}
