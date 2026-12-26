// A project's settings, a page at a time: general, notifications, memory, environment, usage, advanced.
import { Button, IconButton, Input, Modal, Switch, TextArea } from "@earendil-works/elanor-react";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	AddIcon,
	ArchiveIcon,
	BuildIcon,
	CloseIcon,
	ComputerIcon,
	ConfirmSheet,
	DeleteIcon,
	ErrorLine,
	InboxIcon,
	MonitoringIcon,
	NeurologyIcon,
	SettingsIcon,
	useAction,
	useMessages,
	useSheet,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { FolderPicker } from "@earendil-works/pi-roam/v1/web/files";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { type ComponentType, type ReactNode, useState } from "react";
import { MEMORY_INDEX } from "./brief.ts";
import { GOAL_MAX, INSTRUCTIONS_MAX, NOTIFY, type SettingsChange } from "./contract.ts";
import { IconPicker } from "./icon.tsx";
import { messages } from "./messages.ts";
import type { ProjectModel } from "./model.ts";
import styles from "./projects.module.css";
import { SECTIONS, type SectionName } from "./route.ts";
import { ScheduleRow } from "./schedules-tab.tsx";
import { DeleteSheet } from "./thread-menu.tsx";

const SECTION_ICONS: Record<SectionName, ComponentType> = {
	general: SettingsIcon,
	notifications: InboxIcon,
	memory: NeurologyIcon,
	environment: ComputerIcon,
	usage: MonitoringIcon,
	advanced: BuildIcon,
};
const SECTION_WORDS = {
	general: "general",
	notifications: "notifications",
	memory: "memory",
	environment: "environment",
	usage: "usage",
	advanced: "advanced",
} as const satisfies Record<SectionName, string>;

export type SettingsProps = {
	readonly model: ProjectModel;
	readonly name: string;
	readonly section: SectionName;
	readonly onSection: (section: SectionName) => void;
	readonly onClose: () => void;
	readonly onAsk: (text: string) => void;
	/** The project was archived or deleted: its page has nothing left to show. */
	readonly onGone: () => void;
	readonly onOpenThread: (session: ProjectModel["threads"][number]["session"]) => void;
};

export function ProjectSettingsDialog(props: SettingsProps) {
	const { t } = useMessages(messages);
	const { section, onSection, onClose } = props;
	return (
		<Modal.Root onOpenChange={(open) => (open ? undefined : onClose())} open>
			<Modal.Portal>
				<Modal.Backdrop />
				<Modal.Viewport>
					<Modal.Popup className={styles.settings} data-projects-settings={section}>
						<header className={styles.viewerHead}>
							<Modal.Title>{t("projectSettings")}</Modal.Title>
							<span className={styles.grow} />
							<Modal.Close
								render={
									<IconButton aria-label={t("close")} density="compact" hierarchy="tertiary">
										<CloseIcon />
									</IconButton>
								}
							/>
						</header>
						<div className={styles.settingsBody}>
							<nav aria-label={t("sections")} className={styles.sections}>
								{SECTIONS.map((one) => {
									const Icon = SECTION_ICONS[one];
									return (
										<Button
											aria-current={one === section ? "page" : undefined}
											className={styles.navRow}
											hierarchy="tertiary"
											iconStart={<Icon />}
											key={one}
											onClick={() => onSection(one)}
										>
											{t(SECTION_WORDS[one])}
										</Button>
									);
								})}
							</nav>
							<div className={styles.section}>
								<h2>{t(SECTION_WORDS[section])}</h2>
								<Section {...props} />
							</div>
						</div>
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

function Section(props: SettingsProps) {
	switch (props.section) {
		case "general":
			return <General {...props} />;
		case "notifications":
			return <Notifications {...props} />;
		case "memory":
			return <Memory {...props} />;
		case "environment":
			return <Environment {...props} />;
		case "usage":
			return <Usage {...props} />;
		case "advanced":
			return <Advanced {...props} />;
	}
}

/** One setting: its words, and its control at the end. */
function Row({
	title,
	text,
	children,
}: {
	readonly title: string;
	readonly text?: string;
	readonly children: ReactNode;
}) {
	return (
		<div className={styles.setting}>
			<div className={styles.grow}>
				<strong>{title}</strong>
				{text === undefined ? null : <p className={styles.muted}>{text}</p>}
			</div>
			{children}
		</div>
	);
}

/** A longer text, saved when the person says so. */
function LongText({
	label,
	text,
	value,
	max,
	rows,
	placeholder,
	monospace,
	onSave,
}: {
	readonly label: string;
	readonly text: string;
	readonly value: string;
	readonly max: number;
	readonly rows: number;
	readonly placeholder?: string;
	readonly monospace?: boolean;
	readonly onSave: ((value: string) => Promise<boolean>) | undefined;
}) {
	const { t, locale } = useMessages(messages);
	const [draft, setDraft] = useState<string>();
	const shown = draft ?? value;
	const count = new Intl.NumberFormat(locale);
	const [saving, setSaving] = useState(false);
	return (
		<div className={styles.longText}>
			<strong>{label}</strong>
			<p className={styles.muted}>{text}</p>
			<TextArea
				aria-label={label}
				maxLength={max}
				monospace={monospace ?? false}
				onChange={(event) => setDraft(event.currentTarget.value)}
				placeholder={placeholder}
				readOnly={onSave === undefined}
				rows={rows}
				value={shown}
			/>
			<div className={styles.longFoot}>
				{draft === undefined || draft === value || onSave === undefined ? null : (
					<>
						<Button
							density="compact"
							onClick={async () => {
								setSaving(true);
								if (await onSave(draft)) setDraft(undefined);
								setSaving(false);
							}}
							pending={saving}
						>
							{t("saveChanges")}
						</Button>
						<Button density="compact" hierarchy="tertiary" onClick={() => setDraft(undefined)}>
							{t("discard")}
						</Button>
					</>
				)}
				<span className={styles.grow} />
				<span className={styles.muted}>
					{count.format(shown.length)} / {count.format(max)}
				</span>
			</div>
		</div>
	);
}

/** Writes settings: each change its own call. */
function useChange(model: ProjectModel) {
	const action = useAction(model.hub);
	const edit = model.hub.can.edit;
	return {
		may: edit !== undefined,
		error: action.error,
		set: async (change: SettingsChange) => (await action.overlap((ctx) => edit!.set(change, ctx))).kind === "done",
	};
}

const NO_READ = [] as const;

function General({ model, name, onGone }: SettingsProps) {
	const { t } = useMessages(messages);
	const { settings } = model;
	const { may, error, set } = useChange(model);
	const models = useSessionModels(model.project, "new");
	const offered = models.kind === "ready" ? models.rows : undefined;
	const place = useWorkspace(model.project, NO_READ);
	const rename = place.kind === "ready" ? place.held.can.rename : undefined;
	const naming = useAction();
	const [title, setTitle] = useState(name);
	const sheet = useSheet();
	const toggle = (key: "continues" | "open" | "messages") => (
		<Switch.Root
			checked={settings[key]}
			disabled={!may}
			onCheckedChange={(on) => void set({ [key]: on })}
			aria-label={t(TOGGLES[key])}
		>
			<Switch.Thumb />
		</Switch.Root>
	);
	return (
		<>
			<Row title={t("nameAndIcon")}>
				<IconPicker color={settings.color} disabled={!may} icon={settings.icon} onPick={(look) => void set(look)} />
				<Input
					aria-label={t("name")}
					disabled={rename === undefined}
					maxLength={200}
					onBlur={() => {
						if (title.trim() === "" || title.trim() === name) setTitle(name);
						else void naming.run((ctx) => rename!.setName({ name: title.trim() }, ctx));
					}}
					onValueChange={setTitle}
					value={title}
				/>
			</Row>
			<LongText
				label={t("instructions")}
				max={INSTRUCTIONS_MAX}
				onSave={may ? (instructions) => set({ instructions }) : undefined}
				placeholder={t("instructionsExample")}
				rows={5}
				text={t("instructionsText")}
				value={settings.instructions}
			/>
			<h3>{t("models")}</h3>
			<Row text={t("coordinatorText")} title={t("coordinator")}>
				<ModelPicker
					models={offered}
					value={settings.coordinatorModel}
					{...(may ? { onChange: (coordinatorModel) => void set({ coordinatorModel }) } : {})}
				/>
			</Row>
			<Row text={t("threadsText")} title={t("threads")}>
				<ModelPicker
					models={offered}
					value={settings.threadModel}
					{...(may
						? {
								onChange: (threadModel) => void set({ threadModel }),
								onNone: () => void set({ threadModel: null }),
							}
						: {})}
				/>
			</Row>
			<Row text={t("continuesText")} title={t("continues")}>
				{toggle("continues")}
			</Row>
			<Row text={t("openText")} title={t("open")}>
				{toggle("open")}
			</Row>
			<Row title={t("crossMessages")}>{toggle("messages")}</Row>
			<ErrorLine text={error ?? naming.error} />
			<ArchiveRow model={model} name={name} onGone={onGone} />
			<h3>{t("danger")}</h3>
			<Row text={t("deleteProjectText")} title={t("deleteProject")}>
				<Button
					hierarchy="secondary"
					iconStart={<DeleteIcon />}
					onClick={() => sheet.open("delete")}
					semantic="negative"
				>
					{t("deleteThing")}
				</Button>
			</Row>
			{sheet.isOpen("delete") ? (
				<DeleteProject model={model} name={name} onClose={sheet.close} onGone={onGone} />
			) : null}
		</>
	);
}

const TOGGLES = { continues: "continues", open: "open", messages: "crossMessages" } as const;

export function DeleteProject({
	model,
	name,
	onClose,
	onGone,
}: Pick<SettingsProps, "model" | "name" | "onGone"> & { readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	return (
		<DeleteSheet
			name={name}
			onClose={onClose}
			onGone={onGone}
			parent={model.parent}
			text={t("deleteProjectText")}
			workspace={model.project}
		/>
	);
}

export function ArchiveSheet({
	model,
	name,
	onClose,
	onGone,
}: Pick<SettingsProps, "model" | "name" | "onGone"> & { readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const parent = useWorkspace(model.parent, NO_READ);
	const move = parent.kind === "ready" ? parent.held.can.move : undefined;
	return (
		<ConfirmSheet
			act={t("archive")}
			danger={false}
			onClose={onClose}
			onConfirm={async (ctx) => {
				if (move === undefined) throw new Error(t("mayNot"));
				await move.archiveWorkspace({ workspace: model.project, archived: true }, ctx);
				onGone();
			}}
			text={t("archiveText")}
			title={t("archiveTitle", name)}
		/>
	);
}

function ArchiveRow({ model, name, onGone }: Pick<SettingsProps, "model" | "name" | "onGone">) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	return (
		<Row title={t("archiveProject")}>
			<Button hierarchy="secondary" iconStart={<ArchiveIcon />} onClick={() => sheet.open("archive")}>
				{t("archive")}
			</Button>
			{sheet.isOpen("archive") ? (
				<ArchiveSheet model={model} name={name} onClose={sheet.close} onGone={onGone} />
			) : null}
		</Row>
	);
}

const NOTIFY_WORDS = {
	all: "notifyAll",
	coordinator: "notifyCoordinator",
	"needs-you": "notifyNeeds",
	nothing: "notifyNothing",
} as const;

function Notifications({ model }: SettingsProps) {
	const { t } = useMessages(messages);
	const { may, error, set } = useChange(model);
	const known = "Notification" in window;
	const [allowed, setAllowed] = useState(known ? Notification.permission : "denied");
	return (
		<>
			{NOTIFY.map((notify) => (
				<label className={styles.radio} key={notify}>
					<input
						checked={model.settings.notify === notify}
						disabled={!may}
						name="notify"
						onChange={() => void set({ notify })}
						type="radio"
					/>
					{t(NOTIFY_WORDS[notify])}
				</label>
			))}
			<ErrorLine text={error} />
			{allowed === "granted" ? null : allowed === "denied" ? (
				<p className={styles.muted}>{t("notifyBlocked")}</p>
			) : (
				<Row text={t("notifyAskText")} title={t("notifyAsk")}>
					<Button hierarchy="secondary" onClick={async () => setAllowed(await Notification.requestPermission())}>
						{t("allow")}
					</Button>
				</Row>
			)}
		</>
	);
}

function Memory({ model, onAsk }: SettingsProps) {
	const { t } = useMessages(messages);
	const { settings, hub } = model;
	const { may, error, set } = useChange(model);
	const action = useAction(hub);
	const steer = hub.can.steer;
	const files = hub.data.memory;
	const index = files.find((file) => file.name === MEMORY_INDEX);
	const others = files.filter((file) => file.name !== MEMORY_INDEX);
	const [opened, setOpened] = useState<string>();
	const [removing, setRemoving] = useState<string>();
	const write =
		steer === undefined
			? undefined
			: (name: string) => async (text: string) =>
					(await action.overlap((ctx) => steer.writeMemory({ name, text }, ctx))).kind === "done";
	return (
		<>
			<LongText
				label={t("goal")}
				max={GOAL_MAX}
				onSave={may ? (goal) => set({ goal }) : undefined}
				placeholder={t("goalExample")}
				rows={3}
				text={t("goalText")}
				value={settings.goal}
			/>
			<h3>{t("autoMemory")}</h3>
			<LongText
				label={MEMORY_INDEX}
				max={200_000}
				monospace
				onSave={write?.(MEMORY_INDEX)}
				rows={8}
				text={t("memoryIndexText")}
				value={index?.text ?? ""}
			/>
			<h3>{t("memoryFiles")}</h3>
			{others.length === 0 ? <p className={styles.muted}>{t("noMemoryFiles")}</p> : null}
			{others.map((file) => (
				<div key={file.name}>
					<Row title={file.name}>
						<Button
							density="compact"
							hierarchy="tertiary"
							onClick={() => setOpened(opened === file.name ? undefined : file.name)}
						>
							{t(opened === file.name ? "close" : "openIt")}
						</Button>
						{steer === undefined ? null : (
							<Button density="compact" hierarchy="tertiary" onClick={() => setRemoving(file.name)}>
								{t("deleteThing")}
							</Button>
						)}
					</Row>
					{opened === file.name ? (
						<LongText
							label={file.name}
							max={200_000}
							monospace
							onSave={write?.(file.name)}
							rows={10}
							text=""
							value={file.text}
						/>
					) : null}
				</div>
			))}
			<Button hierarchy="secondary" onClick={() => onAsk(t("askMemory"))}>
				{t("tellMemory")}
			</Button>
			<ErrorLine text={error ?? action.error} />
			{removing === undefined ? null : (
				<ConfirmSheet
					act={t("deleteThing")}
					onClose={() => setRemoving(undefined)}
					onConfirm={(ctx) => steer!.removeMemory({ name: removing }, ctx)}
					text={t("deleteFileText")}
					title={t("deleteTitle", removing)}
				/>
			)}
		</>
	);
}

function Environment({ model }: SettingsProps) {
	const { t } = useMessages(messages);
	const { settings, hub } = model;
	const action = useAction(hub);
	const edit = hub.can.edit;
	const sheet = useSheet();
	const machines = useMachines(model.project);
	const machine =
		machines.kind === "ready" ? machines.rows.find((row) => row.machine === settings.machine) : undefined;
	return (
		<>
			<Row text={t("machineText")} title={t("machine")}>
				<span>{machine?.name ?? ""}</span>
			</Row>
			<Row text={t("repositoriesText")} title={t("repositories")}>
				{edit === undefined ? null : (
					<Button hierarchy="secondary" iconStart={<AddIcon />} onClick={() => sheet.open("folder")}>
						{t("add")}
					</Button>
				)}
			</Row>
			{settings.folders.map((folder) => (
				<div className={styles.file} key={folder}>
					<code className={styles.grow}>{folder}</code>
					{edit === undefined ? null : (
						<Button
							density="compact"
							hierarchy="tertiary"
							onClick={() => void action.run((ctx) => edit.removeFolder({ folder }, ctx))}
						>
							{t("remove")}
						</Button>
					)}
				</div>
			))}
			<LongText
				label={t("setupScript")}
				max={20_000}
				monospace
				onSave={
					edit === undefined
						? undefined
						: async (setup) => (await action.overlap((ctx) => edit.setSetup({ setup }, ctx))).kind === "done"
				}
				placeholder="npm ci"
				rows={4}
				text={t("setupScriptText")}
				value={settings.setup}
			/>
			{settings.home === "" ? null : (
				<Row text={settings.home} title={t("projectFolder")}>
					{null}
				</Row>
			)}
			<ErrorLine text={action.error} />
			{sheet.isOpen("folder") ? (
				<FolderPicker
					machine={settings.machine as MachineId}
					onClose={sheet.close}
					onPick={(folder) => {
						sheet.close();
						void action.run((ctx) => edit!.addFolder({ folder }, ctx));
					}}
					workspace={model.project}
				/>
			) : null}
		</>
	);
}

const KINDS = ["input", "output", "cacheWrite", "cacheRead"] as const;
const KIND_WORDS = {
	input: "tokensIn",
	output: "tokensOut",
	cacheWrite: "tokensWrite",
	cacheRead: "tokensRead",
} as const;

function Usage({ model, onOpenThread }: SettingsProps) {
	const { t, locale } = useMessages(messages);
	const short = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
	const percent = new Intl.NumberFormat(locale, { style: "percent" });
	const { threads, schedules } = model.hub.data;
	const spent = threads.flatMap((row) => (row.tokens === null ? [] : [row.tokens]));
	const coordinator = model.settings.coordinatorTokens;
	const all = coordinator === null ? spent : [...spent, coordinator];
	const sums = KINDS.map((kind) => all.reduce((sum, tokens) => sum + tokens[kind], 0));
	const total = sums.reduce((sum, one) => sum + one, 0);
	const sumOf = (tokens: (typeof all)[number] | null) =>
		tokens === null ? 0 : KINDS.reduce((sum, kind) => sum + tokens[kind], 0);
	if (total === 0) return <p className={styles.muted}>{t("noUsage")}</p>;
	const line = (key: string, name: ReactNode, files: number, tokens: number) => (
		<tr key={key}>
			<td>{name}</td>
			<td>{files === 0 ? "" : t("files", files)}</td>
			<td>{short.format(tokens)}</td>
			<td>{percent.format(tokens / total)}</td>
		</tr>
	);
	return (
		<>
			<div className={styles.usageHead}>
				<strong>{t("tokens")}</strong>
				<span>{short.format(total)}</span>
			</div>
			<div aria-hidden="true" className={styles.usageBar}>
				{KINDS.map((kind, index) => (
					<span data-kind={kind} key={kind} style={{ flexGrow: sums[index]! / total }} />
				))}
			</div>
			<ul className={styles.legend}>
				{KINDS.map((kind, index) => (
					<li data-kind={kind} key={kind}>
						{t(KIND_WORDS[kind])} {short.format(sums[index]!)}
					</li>
				))}
			</ul>
			{schedules.length === 0 ? null : (
				<>
					<h3>{t("recurring")}</h3>
					{schedules.map((schedule) => (
						<ScheduleRow key={schedule.id} model={model} schedule={schedule} />
					))}
				</>
			)}
			<table className={styles.table}>
				<thead>
					<tr>
						<th>{t("threads")}</th>
						<th>{t("made")}</th>
						<th>{t("tokens")}</th>
						<th>{t("shareOf")}</th>
					</tr>
				</thead>
				<tbody>
					{line("coordinator", t("coordinator"), 0, sumOf(coordinator))}
					{model.threads
						.filter(({ row }) => row.tokens !== null)
						.sort((a, b) => sumOf(b.row.tokens) - sumOf(a.row.tokens))
						.map((thread) =>
							line(
								thread.session,
								<button
									className={styles.linkButton}
									onClick={() => onOpenThread(thread.session)}
									type="button"
								>
									{thread.name}
								</button>,
								thread.row.files.length,
								sumOf(thread.row.tokens),
							),
						)}
				</tbody>
			</table>
			<p className={styles.muted}>{t("usageNote")}</p>
		</>
	);
}

function Advanced({ model }: SettingsProps) {
	const { t } = useMessages(messages);
	const { settings, hub } = model;
	const pausing = useAction(hub);
	const restarting = useAction(hub);
	const steer = hub.can.steer;
	return (
		<>
			<Row
				text={t(settings.paused ? "pausedText" : "pauseText")}
				title={t(settings.paused ? "resumeProject" : "pauseProject")}
			>
				<Button
					disabled={steer === undefined}
					hierarchy="secondary"
					onClick={() => void pausing.run((ctx) => steer!.pause({ paused: !settings.paused }, ctx))}
					pending={pausing.pending}
				>
					{t(settings.paused ? "resume" : "pause")}
				</Button>
			</Row>
			<Row text={t("restartText")} title={t("restartPi")}>
				<Button
					disabled={steer === undefined}
					hierarchy="secondary"
					onClick={() => void restarting.run((ctx) => steer!.restart(ctx))}
					pending={restarting.pending}
				>
					{t("restart")}
				</Button>
			</Row>
			<ErrorLine text={pausing.error ?? restarting.error} />
		</>
	);
}
