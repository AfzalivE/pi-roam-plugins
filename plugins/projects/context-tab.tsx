// The pane's Context: the project's instructions and its files, those people add and those threads deliver.

import { Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, IconButton, Input, Modal, Search, Stack } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ChevronRightIcon,
	CloseIcon,
	ConfirmSheet,
	DeleteIcon,
	DescriptionIcon,
	DownloadIcon,
	ErrorLine,
	FolderIcon,
	KeepIcon,
	KeepOffIcon,
	Menu,
	MoreHorizIcon,
	SheetFrame,
	UploadFileIcon,
	useAction,
	useMessages,
	usePopup,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useAsked } from "../shared/use-asked.ts";
import { FILE_MAX, type FileRow } from "./contract.ts";
import { messages } from "./messages.ts";
import type { ProjectModel } from "./model.ts";
import styles from "./projects.module.css";

/** A file to add: where it goes in the project's files, and its content. */
export type Upload = { readonly path: string; readonly file: File };

/** `files` as a person's input or drop gave them, hidden ones and `node_modules` left out. */
export function uploadsOf(files: Iterable<File>, into: string): Upload[] {
	return [...files].flatMap((file) => {
		const path = file.webkitRelativePath || file.name;
		const parts = path.split("/");
		if (parts.some((part) => part.startsWith(".") || part === "node_modules")) return [];
		return [{ path: into === "" ? path : `${into}/${path}`, file }];
	});
}

export function ContextTab({
	model,
	onOpen,
	onInstructions,
}: {
	readonly model: ProjectModel;
	readonly onOpen: (path: string) => void;
	readonly onInstructions: () => void;
}) {
	const { t } = useMessages(messages);
	const { hub, settings } = model;
	const steer = hub.can.steer;
	const edit = hub.can.edit;
	const action = useAction(hub);
	const sheet = useSheet();
	const add = usePopup();
	const [folder, setFolder] = useState("");
	const [query, setQuery] = useState("");
	const [byName, setByName] = useState(false);
	const [changes, setChanges] = useState(0);
	const [removing, setRemoving] = useState<FileRow>();
	const [over, setOver] = useState(false);
	const fileInput = useRef<HTMLInputElement>(null);
	const folderInput = useRef<HTMLInputElement>(null);
	// Threads write files too: read again as they deliver, and every so often while this shows.
	const ticks = useTicks(15_000);
	const delivered = model.threads.reduce((sum, { row }) => sum + row.files.length, 0);
	const asked = useAsked(`${settings.home}\n${changes}\n${delivered}\n${ticks}`, (ctx) =>
		hub.can.read!.files({}, ctx),
	);
	const rows = asked.kind === "ready" ? asked.value : [];
	const wanted = query.trim().toLowerCase();
	const shown = rows
		.filter(({ path }) => (wanted === "" ? parentOf(path) === folder : path.toLowerCase().includes(wanted)))
		.sort((a, b) =>
			a.folder !== b.folder
				? a.folder
					? -1
					: 1
				: byName
					? a.path.localeCompare(b.path)
					: b.at - a.at || a.path.localeCompare(b.path),
		);
	const pinned = rows.filter(({ path }) => settings.pinnedFiles.includes(path));
	const writes = steer !== undefined && !settings.paused;
	const upload = async (uploads: readonly Upload[]) => {
		await action.run(async (ctx) => {
			for (const { path, file } of uploads) {
				if (file.size > FILE_MAX) throw new Error(t("tooBigNamed", file.name));
				await steer!.putFile({ path, data: new Uint8Array(await file.arrayBuffer()) }, ctx);
			}
		});
		setChanges((count) => count + 1);
	};
	const drop = (event: DragEvent) => {
		event.preventDefault();
		setOver(false);
		if (writes) void upload(uploadsOf(event.dataTransfer.files, folder));
	};
	const pin = (path: string) =>
		void action.overlap((ctx) =>
			edit!.set(
				{
					pinnedFiles: settings.pinnedFiles.includes(path)
						? settings.pinnedFiles.filter((one) => one !== path)
						: [...settings.pinnedFiles, path],
				},
				ctx,
			),
		);
	const row = (file: FileRow) => (
		<FileLine
			file={file}
			key={file.path}
			name={wanted === "" ? nameOf(file.path) : file.path}
			onOpen={() => {
				if (!file.folder) return onOpen(file.path);
				setQuery("");
				setFolder(file.path);
			}}
			onPin={edit === undefined ? undefined : () => pin(file.path)}
			onRemove={writes ? () => setRemoving(file) : undefined}
			path={`${settings.home}/files/${file.path}`}
			pinned={settings.pinnedFiles.includes(file.path)}
		/>
	);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: a drop target beside the Add menu, which does the same
		<div
			className={styles.tab}
			data-over={over || undefined}
			data-projects-context=""
			onDragLeave={() => setOver(false)}
			onDragOver={(event) => {
				event.preventDefault();
				setOver(true);
			}}
			onDrop={drop}
		>
			<div className={styles.toolbar}>
				<nav aria-label={t("folderPath")} className={styles.crumbs}>
					<Button density="compact" hierarchy="tertiary" onClick={() => setFolder("")}>
						{t("allFiles")}
					</Button>
					{folder === ""
						? null
						: folder.split("/").map((part, index, parts) => (
								<Button
									density="compact"
									hierarchy="tertiary"
									iconStart={<ChevronRightIcon />}
									key={parts.slice(0, index + 1).join("/")}
									onClick={() => setFolder(parts.slice(0, index + 1).join("/"))}
								>
									{part}
								</Button>
							))}
				</nav>
				{writes ? (
					<Menu.Root popup={add}>
						<Menu.Trigger
							render={
								<IconButton aria-label={t("addFiles")} density="compact" hierarchy="tertiary">
									<AddIcon />
								</IconButton>
							}
						/>
						<Menu.Portal>
							<Menu.Positioner align="end" sideOffset={4}>
								<Menu.Popup>
									<Menu.Item icon={<UploadFileIcon />} onClick={() => fileInput.current?.click()}>
										{t("uploadFiles")}
									</Menu.Item>
									<Menu.Item icon={<FolderIcon />} onClick={() => folderInput.current?.click()}>
										{t("uploadFolder")}
									</Menu.Item>
									<Menu.Item icon={<AddIcon />} onClick={() => sheet.open("folder")}>
										{t("newFolder")}
									</Menu.Item>
								</Menu.Popup>
							</Menu.Positioner>
						</Menu.Portal>
					</Menu.Root>
				) : null}
			</div>
			<FileInputs
				fileInput={fileInput}
				folderInput={folderInput}
				onFiles={(files) => void upload(uploadsOf(files, folder))}
			/>
			<Search
				aria-label={t("searchFiles")}
				density="compact"
				onChange={(event) => setQuery(event.currentTarget.value)}
				placeholder={t("searchFiles")}
				value={query}
			/>
			<ErrorLine text={action.error ?? (asked.kind === "failed" ? asked.error : undefined)} />
			<div className={styles.scroll}>
				{folder === "" && wanted === "" ? (
					<button className={styles.instructions} onClick={onInstructions} type="button">
						<strong>{t("instructions")}</strong>
						<span>{settings.instructions || t("noInstructions")}</span>
					</button>
				) : null}
				{folder === "" && wanted === "" && pinned.length > 0 ? (
					<section>
						<h3 className={styles.sectionHead}>{t("pinned")}</h3>
						{pinned.map(row)}
					</section>
				) : null}
				{shown.length === 0 ? (
					<p className={styles.empty}>{t(wanted === "" ? "noFiles" : "noneFound")}</p>
				) : (
					<section>
						<div className={styles.fileHead}>
							<Button density="compact" hierarchy="tertiary" onClick={() => setByName(true)}>
								{t("name")}
							</Button>
							<Button density="compact" hierarchy="tertiary" onClick={() => setByName(false)}>
								{t("edited")}
							</Button>
						</div>
						{shown.map(row)}
					</section>
				)}
			</div>
			{sheet.isOpen("folder") ? (
				<NewFolder
					onClose={sheet.close}
					onMake={async (name) => {
						const result = await action.run((ctx) =>
							steer!.makeFolder({ path: folder === "" ? name : `${folder}/${name}` }, ctx),
						);
						setChanges((count) => count + 1);
						if (result.kind === "done") sheet.close();
					}}
				/>
			) : null}
			{removing === undefined ? null : (
				<ConfirmSheet
					act={t("deleteThing")}
					onClose={() => setRemoving(undefined)}
					onConfirm={async (ctx) => {
						await steer!.removeFile({ path: removing.path }, ctx);
						setChanges((count) => count + 1);
					}}
					text={t(removing.folder ? "deleteFolderText" : "deleteFileText")}
					title={t("deleteTitle", nameOf(removing.path))}
				/>
			)}
		</div>
	);
}

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const parentOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

function useTicks(ms: number): number {
	const [ticks, setTicks] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => {
			if (!document.hidden) setTicks((count) => count + 1);
		}, ms);
		return () => clearInterval(timer);
	}, [ms]);
	return ticks;
}

/** The two hidden inputs the Add menus press: files, and a whole folder. */
export function FileInputs({
	fileInput,
	folderInput,
	onFiles,
}: {
	readonly fileInput: React.RefObject<HTMLInputElement | null>;
	readonly folderInput: React.RefObject<HTMLInputElement | null>;
	readonly onFiles: (files: readonly File[]) => void;
}) {
	const picked = (input: HTMLInputElement) => {
		onFiles([...(input.files ?? [])]);
		input.value = "";
	};
	return (
		<>
			<input hidden multiple onChange={(event) => picked(event.currentTarget)} ref={fileInput} type="file" />
			<input
				hidden
				onChange={(event) => picked(event.currentTarget)}
				ref={(node) => {
					folderInput.current = node;
					// React knows no such attribute.
					node?.setAttribute("webkitdirectory", "");
				}}
				type="file"
			/>
		</>
	);
}

function FileLine({
	file,
	name,
	path,
	pinned,
	onOpen,
	onPin,
	onRemove,
}: {
	readonly file: FileRow;
	readonly name: string;
	readonly path: string;
	readonly pinned: boolean;
	readonly onOpen: () => void;
	readonly onPin: (() => void) | undefined;
	readonly onRemove: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	return (
		<div className={styles.file} data-projects-file={file.path}>
			<button className={styles.fileOpen} onClick={onOpen} type="button">
				{file.folder ? <FolderIcon /> : <DescriptionIcon />}
				<span>{name}</span>
			</button>
			<TimeAgo at={file.at} className={styles.time} />
			<Menu.Root popup={popup}>
				<Menu.Trigger
					render={
						<IconButton aria-label={t("threadMenu", name)} density="compact" hierarchy="tertiary">
							<MoreHorizIcon />
						</IconButton>
					}
				/>
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={4}>
						<Menu.Popup>
							<Menu.Item icon={<DescriptionIcon />} onClick={() => void navigator.clipboard.writeText(path)}>
								{t("copyPath")}
							</Menu.Item>
							{onPin === undefined ? null : (
								<Menu.Item icon={pinned ? <KeepOffIcon /> : <KeepIcon />} onClick={onPin}>
									{t(pinned ? "unpin" : "pin")}
								</Menu.Item>
							)}
							{onRemove === undefined ? null : (
								<Menu.Item icon={<DeleteIcon />} onClick={onRemove}>
									{t("deleteThing")}
								</Menu.Item>
							)}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
		</div>
	);
}

function NewFolder({
	onMake,
	onClose,
}: {
	readonly onMake: (name: string) => Promise<void>;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const [name, setName] = useState("");
	return (
		<SheetFrame onClose={onClose} title={t("newFolder")}>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					if (name.trim() !== "") void onMake(name.trim());
				}}
			>
				<Stack align="stretch" gap="medium">
					<Input aria-label={t("name")} autoFocus maxLength={200} onValueChange={setName} value={name} />
					<div className={styles.actions}>
						<Button hierarchy="secondary" onClick={onClose}>
							{t("cancel")}
						</Button>
						<Button disabled={name.trim() === ""} type="submit">
							{t("create")}
						</Button>
					</div>
				</Stack>
			</form>
		</SheetFrame>
	);
}

const IMAGES: Readonly<Record<string, string>> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	avif: "image/avif",
};

/** A project's file, large, with the thread it came from beside it. */
export function FileViewer({
	model,
	path,
	beside,
	onClose,
}: {
	readonly model: ProjectModel;
	readonly path: string;
	readonly beside?: ReactNode;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const asked = useAsked(path, (ctx) => model.hub.can.read!.readFile({ path }, ctx));
	const data = asked.kind === "ready" ? asked.value : undefined;
	const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
	const url = useUrl(data, IMAGES[extension] ?? "application/octet-stream");
	const text = data === undefined || IMAGES[extension] !== undefined ? undefined : textOf(data);
	return (
		<Modal.Root onOpenChange={(open) => (open ? undefined : onClose())} open>
			<Modal.Portal>
				<Modal.Backdrop />
				<Modal.Viewport>
					<Modal.Popup className={styles.viewer} data-projects-viewer="">
						<header className={styles.viewerHead}>
							<Modal.Title>{path}</Modal.Title>
							<span className={styles.grow} />
							{url === undefined ? null : (
								<a className={styles.download} download={nameOf(path)} href={url}>
									<DownloadIcon /> {t("download")}
								</a>
							)}
							<Modal.Close
								render={
									<IconButton aria-label={t("close")} density="compact" hierarchy="tertiary">
										<CloseIcon />
									</IconButton>
								}
							/>
						</header>
						<div className={styles.viewerBody}>
							<div className={styles.viewerFile}>
								<ErrorLine text={asked.kind === "failed" ? asked.error : undefined} />
								{IMAGES[extension] !== undefined && url !== undefined ? (
									<img alt={nameOf(path)} src={url} />
								) : text === undefined ? (
									data === undefined ? null : (
										<p className={styles.empty}>{t("noPreview")}</p>
									)
								) : extension === "md" || extension === "markdown" ? (
									<Markdown text={text} />
								) : (
									<pre>{text}</pre>
								)}
							</div>
							{beside === undefined ? null : <aside className={styles.viewerThread}>{beside}</aside>}
						</div>
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

/** `data` as text; `undefined` when it is none. */
function textOf(data: Uint8Array): string | undefined {
	try {
		const text = new TextDecoder("utf-8", { fatal: true }).decode(data);
		return text.includes("\0") ? undefined : text;
	} catch {
		return undefined;
	}
}

function useUrl(data: Uint8Array | undefined, type: string): string | undefined {
	const [url, setUrl] = useState<string>();
	useEffect(() => {
		if (data === undefined) return setUrl(undefined);
		const made = URL.createObjectURL(new Blob([data as BlobPart], { type }));
		setUrl(made);
		return () => URL.revokeObjectURL(made);
	}, [data, type]);
	return url;
}

/** A thread's files as cards, each opening in the viewer. */
export function FileCards({
	files,
	session,
	onOpen,
}: {
	readonly files: readonly string[];
	readonly session?: SessionId;
	readonly onOpen: (path: string, thread?: SessionId) => void;
}) {
	if (files.length === 0) return null;
	return (
		<div className={styles.fileCards}>
			{files.map((path) => (
				<button className={styles.fileCard} key={path} onClick={() => onOpen(path, session)} type="button">
					<DescriptionIcon />
					<span>{nameOf(path)}</span>
				</button>
			))}
		</div>
	);
}
