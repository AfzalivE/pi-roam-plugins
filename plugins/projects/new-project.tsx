// The New project dialog: a name with its icon, what to work on, and the context to start with. The project is made
// first; its files upload into it after.
import { Button, Field, IconButton, Input, Stack, TextArea } from "@earendil-works/elanor-react";
import {
	idOf,
	PI_WORKSPACE,
	type SessionId,
	ThingsList,
	until,
	type Workspace,
	type WorkspaceId,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	AddIcon,
	CloseSmallIcon,
	DescriptionIcon,
	ErrorLine,
	FolderIcon,
	type Held,
	Menu,
	SheetFrame,
	UploadFileIcon,
	useAction,
	useHost,
	useMessages,
	usePopup,
	useSheet,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { FolderPicker } from "@earendil-works/pi-roam/v1/web/files";
import { firstOffered } from "@earendil-works/pi-roam/v1/web/providers";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { type DragEvent, useRef, useState } from "react";
import { FileInputs, type Upload, uploadsOf } from "./context-tab.tsx";
import { FILE_MAX, GOAL_MAX, HubKind, Project } from "./contract.ts";
import { IconPicker } from "./icon.tsx";
import { type ColorName, type IconName, lookOf } from "./look.ts";
import { messages } from "./messages.ts";
import { ModelsProblem, ProjectModelPicker, useOffered } from "./offered.tsx";
import styles from "./projects.module.css";

const INFO = ["info"] as const;

type NewProjectProps = {
	/** The person's first project: with a repository, its coordinator looks around at once. */
	readonly first: boolean;
	/** A session whose work the project goes on with. */
	readonly from: SessionId | undefined;
	readonly onMade: (project: WorkspaceId) => void;
	readonly onClose: () => void;
};

export function NewProject(props: NewProjectProps) {
	const { t } = useMessages(messages);
	const place = useWorkspace(PI_WORKSPACE, INFO);
	return (
		<SheetFrame onClose={props.onClose} title={t("newProject")}>
			{place.kind === "ready" ? (
				<NewProjectForm {...props} make={place.held.can.make} pi={place.held.data.info.workspace} />
			) : place.kind === "loading" ? (
				<p className={styles.muted}>{t("loading")}</p>
			) : (
				<ErrorLine text={place.kind === "failed" ? place.error : (place.why ?? t("mayNot"))} />
			)}
		</SheetFrame>
	);
}

/** The dialog's form, once Pi's id is known: its models, defaults and folders are asked for by that id. */
function NewProjectForm({
	pi,
	make,
	first,
	from,
	onMade,
	onClose,
}: NewProjectProps & {
	readonly pi: WorkspaceId;
	readonly make: Held<typeof Workspace, typeof INFO>["can"]["make"];
}) {
	const { t } = useMessages(messages);
	const host = useHost();
	const devices = useThings(pi, { kind: ThisDevice });
	const machine = devices.kind === "ready" ? (devices.rows[0]?.thing as MachineId | undefined) : undefined;
	const offered = useOffered(pi);
	const nearest = useNearestDefaults(pi);
	const preset = nearest.kind === "ready" ? (nearest.defaults?.model ?? null) : null;
	const [chosen, setChosen] = useState<ModelChoice>();
	const model = chosen ?? preset ?? firstOffered(offered.rows);
	const action = useAction();
	const source = useWorkspace(from, INFO);
	const [typed, setName] = useState<string>();
	const name = typed ?? (source.kind === "ready" ? source.held.data.info.name : "");
	const [goal, setGoal] = useState("");
	const [picked, setPicked] = useState<{ readonly icon: IconName; readonly color: ColorName }>();
	const look = picked ?? (name.trim() === "" ? ({ icon: "project", color: "none" } as const) : lookOf(name));
	const [folders, setFolders] = useState<readonly string[]>([]);
	const [uploads, setUploads] = useState<readonly Upload[]>([]);
	const [over, setOver] = useState(false);
	const add = usePopup();
	const sheet = useSheet();
	const fileInput = useRef<HTMLInputElement>(null);
	const folderInput = useRef<HTMLInputElement>(null);
	// Made once: a retry after a failed upload goes on with the project it made.
	const made = useRef<WorkspaceId>(undefined);
	const addFiles = (files: Iterable<File>) => {
		const fresh = uploadsOf(files, "");
		setUploads((now) => [...now.filter(({ path }) => !fresh.some((one) => one.path === path)), ...fresh]);
	};
	const submit = () =>
		action.run(async (ctx) => {
			const large = uploads.find(({ file }) => file.size > FILE_MAX);
			if (large !== undefined) throw new Error(t("tooBigNamed", large.path));
			made.current ??= (
				await make!.makeWorkspace(
					{
						kind: Project.name,
						name: name.trim(),
						input: {
							...look,
							...(goal.trim() === "" ? {} : { goal: goal.trim() }),
							...(folders.length === 0 ? {} : { folders: [...folders] }),
							...(model === null ? {} : { model }),
						},
					},
					ctx,
				)
			).workspace;
			const project = made.current;
			const starts = from !== undefined || (first && folders.length > 0);
			if (uploads.length > 0 || starts)
				await host.root(
					async (scope) => {
						const list = await scope.get(ThingsList, { workspace: project, kind: HubKind.name, from: "" });
						const { rows } = await until(list.list, (now) => now.rows.length > 0, scope);
						const hub = await scope.get(HubKind.contract, {
							workspace: project,
							thing: idOf(HubKind, rows[0]!)!,
						});
						const steer = withTicks(hub, "steer")!;
						for (const { path, file } of uploads)
							await steer.putFile({ path, data: new Uint8Array(await file.arrayBuffer()) }, scope);
						if (from !== undefined) await steer.bringIn({ session: from }, scope);
						else if (starts) await steer.kickOff(scope);
					},
					withAbortSignal(AbortSignal.timeout(300_000), ctx),
				);
			onMade(project);
		});
	const drop = (event: DragEvent) => {
		event.preventDefault();
		setOver(false);
		addFiles(event.dataTransfer.files);
	};
	const ready = name.trim() !== "" && make !== undefined;
	return (
		<>
			<form
				data-projects-new=""
				onSubmit={(event) => {
					event.preventDefault();
					if (ready) void submit();
				}}
			>
				<Stack align="stretch" gap="large">
					{from === undefined ? null : <p className={styles.muted}>{t("fromSession")}</p>}
					<div className={styles.field}>
						<label htmlFor="afzal-projects-name">{t("name")}</label>
						<div className={styles.nameRow}>
							<IconPicker {...look} onPick={setPicked} />
							<Input
								autoFocus
								id="afzal-projects-name"
								maxLength={200}
								onValueChange={setName}
								placeholder={t("nameExample")}
								value={name}
							/>
						</div>
					</div>
					<Field.Root className={styles.field}>
						<Field.Label>
							<span>
								{t("workOn")} <span className={styles.muted}>{t("optional")}</span>
							</span>
						</Field.Label>
						<TextArea
							maxLength={GOAL_MAX}
							onChange={(event) => setGoal(event.currentTarget.value)}
							placeholder={t("goalExample")}
							rows={3}
							value={goal}
						/>
					</Field.Root>
					<section
						aria-label={t("context")}
						className={styles.contextBox}
						data-over={over || undefined}
						onDragLeave={() => setOver(false)}
						onDragOver={(event) => {
							event.preventDefault();
							setOver(true);
						}}
						onDrop={drop}
					>
						<div className={styles.toolbar}>
							<span className={styles.grow}>
								{t("context")} <span className={styles.muted}>{t("optional")}</span>
							</span>
							<Menu.Root popup={add}>
								<Menu.Trigger
									render={
										<IconButton aria-label={t("addContext")} density="compact" hierarchy="tertiary">
											<AddIcon />
										</IconButton>
									}
								/>
								<Menu.Portal>
									<Menu.Positioner align="end" sideOffset={4}>
										<Menu.Popup>
											<Menu.Item
												disabled={machine === undefined}
												icon={<FolderIcon />}
												onClick={() => sheet.open("folder")}
											>
												{t("addRepository")}
											</Menu.Item>
											<Menu.Item icon={<UploadFileIcon />} onClick={() => fileInput.current?.click()}>
												{t("uploadFiles")}
											</Menu.Item>
											<Menu.Item icon={<UploadFileIcon />} onClick={() => folderInput.current?.click()}>
												{t("uploadFolder")}
											</Menu.Item>
										</Menu.Popup>
									</Menu.Positioner>
								</Menu.Portal>
							</Menu.Root>
						</div>
						<FileInputs fileInput={fileInput} folderInput={folderInput} onFiles={addFiles} />
						{folders.length === 0 && uploads.length === 0 ? (
							<p className={styles.dropHint}>{t("dropHint")}</p>
						) : null}
						{folders.map((folder) => (
							<ContextLine
								icon={<FolderIcon />}
								key={folder}
								name={folder}
								onRemove={() => setFolders(folders.filter((one) => one !== folder))}
							/>
						))}
						{uploads.map(({ path }) => (
							<ContextLine
								icon={<DescriptionIcon />}
								key={path}
								name={path}
								onRemove={() => setUploads(uploads.filter((one) => one.path !== path))}
							/>
						))}
					</section>
					<div className={styles.field}>
						<span>{t("model")}</span>
						<ProjectModelPicker addProvidersAt={pi} offered={offered} onChange={setChosen} value={model} />
						<ModelsProblem offered={offered} />
					</div>
					<ErrorLine text={action.error} />
					<div className={styles.actions}>
						<Button hierarchy="secondary" onClick={onClose}>
							{t("cancel")}
						</Button>
						<Button disabled={!ready} pending={action.pending} type="submit">
							{t("createProject")}
						</Button>
					</div>
				</Stack>
			</form>
			{sheet.isOpen("folder") && machine !== undefined ? (
				<FolderPicker
					machine={machine}
					onClose={sheet.close}
					onPick={(folder) => {
						sheet.close();
						setFolders([...new Set([...folders, folder])]);
					}}
					workspace={pi}
				/>
			) : null}
		</>
	);
}

function ContextLine({
	icon,
	name,
	onRemove,
}: {
	readonly icon: React.ReactNode;
	readonly name: string;
	readonly onRemove: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.contextLine}>
			{icon}
			<span className={styles.grow}>{name}</span>
			<IconButton aria-label={t("removeNamed", name)} density="compact" hierarchy="tertiary" onClick={onRemove}>
				<CloseSmallIcon />
			</IconButton>
		</div>
	);
}
