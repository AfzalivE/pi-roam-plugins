// The Review pane's file list (`FileList`): a row per changed file, in path order, with its icon, its folder, its Viewed
// box, how it changed, and Discard while the pointer is on it. A new folder of many files is one row that opens on its
// files, asked for then (`files` with `folder`). A click shows the file's diff.
import { Button, IconButton, Text } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import type { ChangedFile, ChangedFiles, NewFolder } from "@earendil-works/pi-roam/v1/vcs";
import {
	ChevronRightIcon,
	DeleteIcon,
	ErrorLine,
	ExpandMoreIcon,
	UndoIcon,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { memo, useMemo, useState } from "react";
import type { Thread } from "./anchors.ts";
import type { Review } from "./comments.tsx";
import { FileIcon } from "./file-icon.tsx";
import { type SectionPlace, StatusLetter } from "./file-section.tsx";
import { type Loaded, useLoad } from "./load.ts";
import { messages } from "./messages.ts";
import styles from "./review.module.css";
import { type Viewed, viewedKey } from "./viewed.ts";

/** What every row shares: where it reads, the reader's choices, and what its controls do. */
export type ListShared = {
	readonly place: SectionPlace;
	readonly branch: ReadonlyMap<string, Loaded<ChangedFiles>>;
	readonly stale: boolean;
	readonly review: Review;
	readonly byFile: ReadonlyMap<string, readonly Thread[]>;
	readonly viewed: Viewed;
	readonly onViewed: (file: ChangedFile, digest: string | undefined) => void;
	/** The file at the top of the diffs. */
	readonly current: string | undefined;
	/** The new folders the reader opened, by path. */
	readonly folders: ReadonlyMap<string, boolean>;
	readonly onFolder: (path: string, open: boolean) => void;
	/** Picks `file`; `listed`: its diff is among the pane's (not inside a new folder). */
	readonly onPick: (file: ChangedFile, listed: boolean) => void;
	readonly onDiscard: ((file: ChangedFile, ctx: Context) => Promise<unknown>) | undefined;
};

/** The rows of `changed`; `listed`: their files' diffs are among the pane's. */
export function FileList({
	changed,
	listed,
	shared,
}: {
	readonly changed: ChangedFiles;
	readonly listed: boolean;
	readonly shared: ListShared;
}) {
	const rows = useMemo(
		() =>
			[
				...changed.files.map((file) => ({ path: file.path, file })),
				...changed.folders.map((folder) => ({ path: folder.path, folder })),
			].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
		[changed],
	);
	return (
		<ul className={styles.list}>
			{rows.map((row) => (
				<li key={row.path}>
					{"file" in row ? (
						<FileRow
							comments={count(shared.byFile.get(row.path))}
							current={shared.current === row.path}
							file={row.file}
							listed={listed}
							onDiscard={shared.onDiscard}
							onPick={shared.onPick}
							onViewed={shared.onViewed}
							stale={shared.stale}
							viewed={shared.viewed.has(viewedKey(row.file))}
						/>
					) : (
						<FolderRow folder={row.folder} shared={shared} />
					)}
				</li>
			))}
		</ul>
	);
}

const count = (threads: readonly Thread[] | undefined) =>
	threads?.reduce((sum, thread) => sum + 1 + thread.replies.length, 0) ?? 0;

/** A path's name, and its folder quiet at the row's end, cut at its start: the nearest folders say most. */
function RowPath({ path }: { readonly path: string }) {
	const cut = path.lastIndexOf("/");
	return (
		<>
			<span className={styles.rowName}>{path.slice(cut + 1)}</span>
			<span className={styles.rowFolder}>
				<bdi dir="ltr">{cut === -1 ? "" : path.slice(0, cut)}</bdi>
			</span>
		</>
	);
}

/** A file takes just its own state: a scroll shouldn't draw thousands of other rows. */
const FileRow = memo(function FileRow({
	file,
	listed,
	current,
	viewed,
	comments,
	stale,
	onPick,
	onViewed,
	onDiscard,
}: {
	readonly file: ChangedFile;
	readonly listed: boolean;
	readonly current: boolean;
	readonly viewed: boolean;
	readonly comments: number;
	readonly stale: boolean;
	readonly onPick: ListShared["onPick"];
	readonly onViewed: ListShared["onViewed"];
	readonly onDiscard: ListShared["onDiscard"];
}) {
	const { t } = useMessages(messages);
	const [asking, setAsking] = useState(false);
	const discarding = useAction();
	const { path, status } = file;
	if (asking && onDiscard !== undefined)
		return (
			<div className={styles.ask} data-review-ask="">
				<Text>{t(status === "added" ? "askDelete" : "askDiscard", path.slice(path.lastIndexOf("/") + 1))}</Text>
				<Button density="compact" hierarchy="tertiary" onClick={() => setAsking(false)}>
					{t("cancel")}
				</Button>
				<Button
					data-review-discard-yes=""
					density="compact"
					disabled={stale}
					hierarchy="secondary"
					onClick={async () => {
						await discarding.run((ctx) => onDiscard(file, ctx));
						setAsking(false);
					}}
					pending={discarding.pending}
				>
					{t(status === "added" ? "delete" : "discard")}
				</Button>
			</div>
		);
	return (
		<>
			<div className={styles.fileRow} data-current={current || undefined} data-viewed={viewed || undefined}>
				<button
					aria-current={current || undefined}
					className={styles.rowMain}
					data-review-tree-file={path}
					onClick={() => !stale && onPick(file, listed)}
					title={path}
					type="button"
				>
					<FileIcon name={path.slice(path.lastIndexOf("/") + 1)} />
					<RowPath path={path} />
				</button>
				{comments > 0 ? <span className={styles.commentCount}>{comments}</span> : null}
				{onDiscard === undefined ? null : (
					<IconButton
						aria-label={t("discardFile", path)}
						className={styles.discard}
						data-review-discard={path}
						disabled={stale}
						hierarchy="tertiary"
						onClick={() => setAsking(true)}
						title={t("discard")}
					>
						{status === "added" ? <DeleteIcon /> : <UndoIcon />}
					</IconButton>
				)}
				<input
					aria-label={t("viewedFile", path)}
					checked={viewed}
					data-review-row-viewed={path}
					disabled={stale}
					// The diff may not be read yet: its section fills in the digest.
					onChange={(event) => onViewed(file, event.target.checked ? "" : undefined)}
					title={t("viewed")}
					type="checkbox"
				/>
				<StatusLetter status={status} />
			</div>
			<ErrorLine text={discarding.error} />
		</>
	);
});

/** A new folder's row, and its files while open: their diffs are not among the pane's. */
function FolderRow({ folder: { path, files }, shared }: { readonly folder: NewFolder; readonly shared: ListShared }) {
	const { t } = useMessages(messages);
	const open = shared.folders.get(path) ?? false;
	return (
		<>
			<div className={styles.fileRow}>
				<button
					aria-expanded={open}
					className={styles.rowMain}
					data-review-tree-folder={path}
					onClick={() => !shared.stale && shared.onFolder(path, !open)}
					title={path}
					type="button"
				>
					{open ? <ExpandMoreIcon /> : <ChevronRightIcon />}
					<FileIcon folder name={path} />
					<RowPath path={path} />
				</button>
				<span className={styles.rowCount}>{t("fileCount", files)}</span>
				<StatusLetter status="added" />
			</div>
			{open ? <NewFolderRows path={path} shared={shared} /> : null}
		</>
	);
}

function NewFolderRows({ path, shared }: { readonly path: string; readonly shared: ListShared }) {
	const { t } = useMessages(messages);
	const { place, branch, review, stale } = shared;
	// Reuse a refresh's failure only in a folder that was already open. Reopening retries.
	const [openedAt] = useState(place);
	const known = branch.get(path);
	const failed = known?.kind === "failed" && place !== openedAt;
	// Feed even a preloaded answer through useLoad, so it remains visible while the next
	// refresh loads this folder independently (the reader may have picked a different file).
	const changed = useLoad(
		place,
		({ at, range }, ctx) =>
			known?.kind === "ready" ? Promise.resolve(known.value) : review.files({ at, range, folder: path }, ctx),
		!stale && !failed,
	);
	const waiting = !stale && changed.kind === "ready" && changed.stale;
	const children = useMemo(() => (waiting ? { ...shared, stale: true } : shared), [shared, waiting]);
	if (failed) return <ErrorLine text={known.error} />;
	if (changed.kind === "failed") return <ErrorLine text={changed.error} />;
	if (changed.kind === "loading") return <Text className={styles.note}>{t("loading")}</Text>;
	return (
		<div aria-disabled={waiting || undefined} className={styles.inside} data-stale={waiting || undefined}>
			<FileList changed={changed.value} listed={false} shared={children} />
			{changed.value.cut ? <Text className={styles.note}>{t("filesCut")}</Text> : null}
		</div>
	);
}
