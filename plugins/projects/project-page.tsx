// A project: the coordinator's conversation, and the pane beside it with its threads, files, schedules and custom view.
import { Button, Chip, IconButton } from "@earendil-works/elanor-react";
import {
	bool,
	num,
	obj,
	PI_WORKSPACE,
	type RequestId,
	type SessionId,
	type Static,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ArchiveIcon,
	ArrowBackIcon,
	BoltIcon,
	CloseSmallIcon,
	CompressIcon,
	DeleteIcon,
	DockToRightIcon,
	EditIcon,
	ErrorLine,
	ForumIcon,
	HistoryIcon,
	homePath,
	KeepIcon,
	KeepOffIcon,
	Menu,
	MoreHorizIcon,
	NotAvailable,
	navigate,
	OpenInFullIcon,
	plugin,
	RequestSheet,
	SettingsIcon,
	SheetFrame,
	StepsIcon,
	useAction,
	useLinks,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	usePopup,
	useRequest,
	useSelection,
	useSheet,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import type { SessionComposerHandle } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ThreadChip, ThreadHead } from "./cards.tsx";
import { Banner, Chat } from "./chat.tsx";
import { ContextTab, FileViewer } from "./context-tab.tsx";
import { ProjectsApp } from "./contract.ts";
import { ProjectIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import {
	ProjectContext,
	type ProjectModel,
	type ProjectPage,
	type Thread,
	useProject,
	useProjectPage,
} from "./model.ts";
import { AllSessions } from "./own.ts";
import styles from "./projects.module.css";
import { type Place, START, type Tab } from "./route.ts";
import { SchedulesTab } from "./schedules-tab.tsx";
import { ArchiveSheet, DeleteProject, ProjectSettingsDialog } from "./settings.tsx";
import { RenameSheet, ThreadMenu } from "./thread-menu.tsx";
import { ThreadsTab } from "./threads-tab.tsx";
import { ViewTab } from "./view-tab.tsx";

const Pane = obj({ open: bool(), wide: bool(), size: num(), scheduled: bool(), view: bool() });
type Pane = Static<typeof Pane>;
/** How the person has the pane, on this device, for every project. */
const PaneSlot = plugin("afzal.projects").pageSlot<Pane>("pane", {
	initial: { open: true, wide: false, size: 460, scheduled: false, view: false },
	stored: { version: 1, schema: Pane },
});

export function ProjectScreen({
	project,
	parent,
	name,
	route,
}: {
	readonly project: WorkspaceId;
	readonly parent: WorkspaceId;
	readonly name: string;
	readonly route: ViewRoute<Place>;
}) {
	const { t } = useMessages(messages);
	const hold = useProject(project, parent);
	if (hold.kind === "loading") return <p className={styles.empty}>{t("loading")}</p>;
	if (hold.kind === "gone") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	return <Shown model={hold.model} name={name} route={route} />;
}

function Shown({
	model,
	name,
	route,
}: {
	readonly model: ProjectModel;
	readonly name: string;
	readonly route: ViewRoute<Place>;
}) {
	const { t } = useMessages(messages);
	const { settings, coordinator, waiting } = model;
	const narrow = useNarrowViewport();
	const links = useLinks();
	const composer = useRef<SessionComposerHandle>(null);
	const [pane, setPane] = usePageSlot(PaneSlot);
	const [file, setFile] = useState<{ readonly path: string; readonly thread: SessionId | undefined }>();
	const resuming = useAction(model.hub);
	const steer = model.hub.can.steer;
	// The settings lie over whatever the pane showed.
	const [under, setUnder] = useState<Place>(START);
	const asked = route.value.kind === "settings" ? under : route.value;
	// The coordinator's own address is the project's.
	const place = asked.kind === "thread" && asked.session === settings.coordinator ? START : asked;
	const thread = place.kind === "thread" ? model.threads.find(({ session }) => session === place.session) : undefined;
	const { go } = route;
	// A phone shows one side at a time: the pane only once asked for.
	const [phonePane, setPhonePane] = useState(false);
	const paneShown = narrow ? phonePane || place.kind === "thread" : pane.open || place.kind === "thread";
	const openThread = useCallback((session: SessionId) => go({ kind: "thread", session }), [go]);
	const draft = useCallback(
		(text: string) => {
			setPhonePane(false);
			if (narrow) go(START);
			composer.current?.fill(text);
		},
		[go, narrow],
	);
	const page = useMemo(
		(): ProjectPage => ({ model, openThread, openFile: (path, from) => setFile({ path, thread: from }), draft }),
		[model, openThread, draft],
	);
	const closeAll = () =>
		links.replace({ kind: "workspace", workspace: model.parent }, { kind: "app", app: ProjectsApp });
	const resume =
		steer === undefined ? undefined : () => void resuming.run((ctx) => steer.pause({ paused: false }, ctx));
	const banner = settings.paused ? (
		<Banner
			act={t("resume")}
			onAct={resume}
			pending={resuming.pending}
			text={t("pausedLine")}
			title={t("pausedTitle")}
		/>
	) : undefined;
	const fileThread = file === undefined ? undefined : model.threads.find(({ session }) => session === file.thread);
	return (
		<ProjectContext value={page}>
			<div
				className={styles.project}
				data-pane={paneShown || undefined}
				data-projects-project={model.project}
				data-wide={(pane.wide && paneShown && !narrow) || undefined}
			>
				<section aria-label={t("chat")} className={styles.main}>
					<Header
						model={model}
						name={name}
						onGone={closeAll}
						onPane={() => (narrow ? setPhonePane(true) : setPane((now) => ({ ...now, open: !now.open })))}
						onSettings={() => {
							setUnder(place);
							go({ kind: "settings", section: "general" });
						}}
						paneShown={paneShown}
					/>
					<ErrorLine text={resuming.error} />
					{coordinator === undefined ? (
						<p className={styles.empty}>{t("settingUp")}</p>
					) : (
						<Chat
							above={waiting.length === 0 ? null : <Waiting threads={waiting} />}
							composer={composer}
							main={coordinator.main}
							paused={banner}
							placement="main"
							session={coordinator.session}
							start={
								coordinator.fresh && model.threads.length === 0 ? (
									<Starters model={model} name={name} onSay={(text) => composer.current?.fill(text)} />
								) : null
							}
						/>
					)}
				</section>
				{paneShown ? (
					<>
						{narrow || pane.wide ? null : (
							<Splitter onSize={(size) => setPane((now) => ({ ...now, size }))} size={pane.size} />
						)}
						<aside
							aria-label={t("overview")}
							className={styles.pane}
							style={narrow || pane.wide ? undefined : { inlineSize: pane.size }}
						>
							<PaneHead
								model={model}
								onClose={() => {
									setPhonePane(false);
									if (place.kind === "thread") go(START);
									if (!narrow) setPane((now) => ({ ...now, open: false }));
								}}
								onPane={(change) => setPane((now) => ({ ...now, ...change }))}
								onTab={(tab) => go({ kind: "tab", tab })}
								pane={pane}
								tab={place.kind === "tab" ? place.tab : "threads"}
							/>
							{place.kind === "thread" ? (
								thread === undefined ? (
									<p className={styles.empty}>{t("threadGone")}</p>
								) : (
									<ThreadPane banner={banner} model={model} onBack={() => go(START)} thread={thread} />
								)
							) : (
								<TabBody
									model={model}
									onAsk={draft}
									onInstructions={() => {
										setUnder(place);
										go({ kind: "settings", section: "general" });
									}}
									tab={place.kind === "tab" ? place.tab : "threads"}
								/>
							)}
						</aside>
					</>
				) : null}
				{file === undefined ? null : (
					<FileViewer
						beside={
							fileThread === undefined ? undefined : (
								<ThreadPane banner={banner} model={model} thread={fileThread} />
							)
						}
						model={model}
						onClose={() => setFile(undefined)}
						path={file.path}
					/>
				)}
				{route.value.kind === "settings" ? (
					<ProjectSettingsDialog
						model={model}
						name={name}
						onAsk={(text) => {
							go(under);
							draft(text);
						}}
						onClose={() => go(under)}
						onGone={closeAll}
						onOpenThread={openThread}
						onSection={(section) => route.replace({ kind: "settings", section })}
						section={route.value.section}
					/>
				) : null}
			</div>
		</ProjectContext>
	);
}

function TabBody({
	tab,
	model,
	onAsk,
	onInstructions,
}: {
	readonly tab: Tab;
	readonly model: ProjectModel;
	readonly onAsk: (text: string) => void;
	readonly onInstructions: () => void;
}) {
	const page = useProjectPage()!;
	switch (tab) {
		case "threads":
			return <ThreadsTab model={model} onOpen={page.openThread} />;
		case "context":
			return <ContextTab model={model} onInstructions={onInstructions} onOpen={page.openFile} />;
		case "scheduled":
			return <SchedulesTab model={model} onAsk={onAsk} />;
		case "view":
			return <ViewTab model={model} onAsk={onAsk} />;
	}
}

/** A thread in the pane: its plan and files over its own conversation. */
function ThreadPane({
	thread,
	model,
	banner,
	onBack,
}: {
	readonly thread: Thread;
	readonly model: ProjectModel;
	readonly banner: ReactNode;
	readonly onBack?: () => void;
}) {
	const { t } = useMessages(messages);
	const composer = useRef<SessionComposerHandle>(null);
	const { overlap } = useAction(model.hub);
	const steer = model.hub.can.steer;
	const { session, row } = thread;
	// Seen: shown here is read.
	useEffect(() => {
		if (row.unread && steer !== undefined)
			void overlap((ctx) => steer.mark({ sessions: [session], unread: false }, ctx));
	}, [row.unread, steer, overlap, session]);
	return (
		<div className={styles.threadPane} data-projects-open={session}>
			<div className={styles.toolbar}>
				{onBack === undefined ? null : (
					<IconButton aria-label={t("back")} density="compact" hierarchy="tertiary" onClick={onBack}>
						<ArrowBackIcon />
					</IconButton>
				)}
				<strong className={styles.paneTitle}>{thread.name}</strong>
				<ThreadMenu model={model} onGone={onBack} thread={thread} />
			</div>
			<ThreadHead thread={thread} />
			<Chat composer={composer} main={thread.main} paused={banner || undefined} placement="side" session={session} />
		</div>
	);
}

/** What the threads ask, over the coordinator's composer: answered here or in the thread. */
function Waiting({ threads }: { readonly threads: readonly Thread[] }) {
	const { t } = useMessages(messages);
	const page = useProjectPage()!;
	return (
		<div className={styles.waiting} data-projects-waiting="">
			{threads.flatMap((thread) =>
				thread.requests.map((request) => (
					<div className={styles.waitingOne} key={request}>
						<div className={styles.newsHead}>
							<ThreadChip session={thread.session} title={thread.name} />
							<span className={styles.grow} />
							<Button density="compact" hierarchy="tertiary" onClick={() => page.openThread(thread.session)}>
								{t("viewThread")}
							</Button>
						</div>
						<OpenRequest request={request} />
					</div>
				)),
			)}
		</div>
	);
}

/** A request open in a thread, answered in place: any type, by its own form. */
function OpenRequest({ request }: { readonly request: RequestId }) {
	const state = useRequest(request);
	const sheet = useSheet();
	const { shown } = state;
	if (shown === undefined) return null;
	return (
		<div className={styles.card}>
			<strong className={styles.asked}>{state.renderDescription(shown)}</strong>
			{state.renderForm(() => sheet.open("request"))}
			{sheet.isOpen("request") ? (
				<SheetFrame onClose={sheet.close} title={shown.description}>
					<RequestSheet state={state} />
				</SheetFrame>
			) : null}
		</div>
	);
}

/** A new project's first words: ways to begin, until its first thread. */
function Starters({
	model,
	name,
	onSay,
}: {
	readonly model: ProjectModel;
	readonly name: string;
	readonly onSay: (text: string) => void;
}) {
	const { t } = useMessages(messages);
	const starters = [
		["recent", <HistoryIcon key="recent" />, "recentPrompt"],
		["addRepo", <AddIcon key="repo" />, "addRepoPrompt"],
		["plan", <StepsIcon key="plan" />, "planPrompt"],
		["tools", <BoltIcon key="tools" />, "toolsPrompt"],
	] as const;
	return (
		<div className={styles.starters} data-projects-starters="">
			<p>{t("greeting", name)}</p>
			<div className={styles.actionsStart}>
				{starters.map(([label, icon, prompt]) => (
					<Button
						density="compact"
						disabled={model.settings.paused}
						hierarchy="secondary"
						iconStart={icon}
						key={label}
						onClick={() => onSay(t(prompt))}
					>
						{t(label)}
					</Button>
				))}
			</div>
		</div>
	);
}

function Header({
	model,
	name,
	paneShown,
	onPane,
	onSettings,
	onGone,
}: {
	readonly model: ProjectModel;
	readonly name: string;
	readonly paneShown: boolean;
	readonly onPane: () => void;
	readonly onSettings: () => void;
	readonly onGone: () => void;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const popup = usePopup();
	const sheet = useSheet();
	const action = useAction(model.hub);
	const { settings } = model;
	const edit = model.hub.can.edit;
	const needs = model.threads.some(({ group }) => group === "waiting");
	return (
		<header className={styles.header}>
			{/* The rail names the other projects; a phone has none. */}
			{narrow ? (
				<IconButton
					aria-label={t("allProjects")}
					data-projects-back=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => navigate(homePath([], ProjectsApp))}
				>
					<ArrowBackIcon />
				</IconButton>
			) : null}
			<ProjectIcon color={settings.color} icon={settings.icon} tile />
			<h1 className={styles.headerName}>{name}</h1>
			<Menu.Root popup={popup}>
				<Menu.Trigger
					render={
						<IconButton aria-label={t("threadMenu", name)} density="compact" hierarchy="tertiary">
							<MoreHorizIcon />
						</IconButton>
					}
				/>
				<Menu.Portal>
					<Menu.Positioner align="start" sideOffset={4}>
						<Menu.Popup>
							{edit === undefined ? null : (
								<Menu.Item
									icon={settings.pinned ? <KeepOffIcon /> : <KeepIcon />}
									onClick={() => void action.overlap((ctx) => edit.set({ pinned: !settings.pinned }, ctx))}
								>
									{t(settings.pinned ? "unpin" : "pin")}
								</Menu.Item>
							)}
							<Menu.Item icon={<EditIcon />} onClick={() => sheet.open("rename")}>
								{t("rename")}
							</Menu.Item>
							{model.hub.can.steer === undefined || settings.paused ? null : (
								<Menu.Item icon={<ForumIcon />} onClick={() => sheet.open("bring")}>
									{t("bringIn")}
								</Menu.Item>
							)}
							<Menu.Item icon={<SettingsIcon />} onClick={onSettings}>
								{t("projectSettings")}
							</Menu.Item>
							<Menu.Separator />
							<Menu.Item icon={<ArchiveIcon />} onClick={() => sheet.open("archive")}>
								{t("archive")}
							</Menu.Item>
							<Menu.Item icon={<DeleteIcon />} onClick={() => sheet.open("delete")}>
								{t("deleteThing")}
							</Menu.Item>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			{settings.paused ? (
				<Chip.Root density="compact" variant="soft">
					<Chip.Label>{t("pausedChip")}</Chip.Label>
				</Chip.Root>
			) : null}
			<ErrorLine text={action.error} />
			<span className={styles.grow} />
			<IconButton
				aria-label={t("projectSettings")}
				data-projects-gear=""
				density="compact"
				hierarchy="tertiary"
				onClick={onSettings}
			>
				<SettingsIcon />
			</IconButton>
			<span className={styles.withDot}>
				<IconButton
					aria-expanded={paneShown}
					aria-label={t("overview")}
					data-projects-toggle=""
					density="compact"
					hierarchy="tertiary"
					onClick={onPane}
				>
					<DockToRightIcon />
				</IconButton>
				{needs && !paneShown ? <span aria-label={t("groupWaiting")} className={styles.unread} role="img" /> : null}
			</span>
			{sheet.isOpen("bring") ? <BringIn model={model} onClose={sheet.close} /> : null}
			{sheet.isOpen("rename") ? <RenameSheet name={name} onClose={sheet.close} workspace={model.project} /> : null}
			{sheet.isOpen("archive") ? (
				<ArchiveSheet model={model} name={name} onClose={sheet.close} onGone={onGone} />
			) : null}
			{sheet.isOpen("delete") ? (
				<DeleteProject model={model} name={name} onClose={sheet.close} onGone={onGone} />
			) : null}
		</header>
	);
}

/** Picks a session whose work the project goes on with. */
function BringIn({ model, onClose }: { readonly model: ProjectModel; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const sessions = useSelection(AllSessions, { workspace: PI_WORKSPACE });
	const action = useAction(model.hub);
	const others = sessions.kind === "ready" ? sessions.rows.filter((row) => row.parent !== model.project) : [];
	return (
		<SheetFrame onClose={onClose} title={t("bringIn")}>
			<p className={styles.muted}>{t("bringInText")}</p>
			<ErrorLine text={action.error} />
			{others.map((row) => (
				<Button
					className={styles.choice}
					disabled={action.pending}
					hierarchy="tertiary"
					key={row.row}
					onClick={async () => {
						const session = sessionOf(row.row as WorkspaceId);
						const result = await action.run((ctx) => model.hub.can.steer!.bringIn({ session }, ctx));
						if (result.kind === "done") onClose();
					}}
				>
					{row.name}
				</Button>
			))}
			{sessions.kind === "ready" && sessions.moreAfter ? (
				<Button
					hierarchy="tertiary"
					onClick={() => void action.run((ctx) => sessions.more(ctx))}
					pending={action.pending}
				>
					{t("more")}
				</Button>
			) : null}
		</SheetFrame>
	);
}

const TAB_WORDS = {
	threads: "threads",
	context: "context",
	scheduled: "scheduled",
	view: "customView",
} as const satisfies Record<Tab, string>;

function PaneHead({
	model,
	tab,
	pane,
	onTab,
	onPane,
	onClose,
}: {
	readonly model: ProjectModel;
	readonly tab: Tab;
	readonly pane: Pane;
	readonly onTab: (tab: Tab) => void;
	readonly onPane: (change: Partial<Pane>) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const narrow = useNarrowViewport();
	const scheduled = pane.scheduled || tab === "scheduled";
	const view = pane.view || tab === "view";
	const shown: readonly Tab[] = [
		"threads",
		"context",
		...(scheduled ? ["scheduled" as const] : []),
		...(view ? ["view" as const] : []),
	];
	const needs = model.threads.some(({ group }) => group === "waiting");
	const open = (extra: "scheduled" | "view") => {
		onPane({ [extra]: true });
		onTab(extra);
	};
	return (
		<header className={styles.paneHead}>
			<div aria-label={t("overview")} className={styles.tabs} role="tablist">
				{shown.map((one) => (
					<span className={styles.tabOne} data-on={one === tab || undefined} key={one}>
						<Button
							aria-selected={one === tab}
							data-projects-tab={one}
							density="compact"
							hierarchy="tertiary"
							onClick={() => onTab(one)}
							role="tab"
						>
							{t(TAB_WORDS[one])}
							{one === "threads" && needs ? <span className={styles.unread} /> : null}
						</Button>
						{one === "scheduled" || one === "view" ? (
							<IconButton
								aria-label={t("closeTab", t(TAB_WORDS[one]))}
								density="compact"
								hierarchy="tertiary"
								onClick={() => {
									onPane({ [one]: false });
									if (one === tab) onTab("threads");
								}}
							>
								<CloseSmallIcon />
							</IconButton>
						) : null}
					</span>
				))}
				{scheduled && view ? null : (
					<Menu.Root popup={popup}>
						<Menu.Trigger
							render={
								<IconButton aria-label={t("newTab")} density="compact" hierarchy="tertiary">
									<AddIcon />
								</IconButton>
							}
						/>
						<Menu.Portal>
							<Menu.Positioner align="start" sideOffset={4}>
								<Menu.Popup>
									{scheduled ? null : (
										<Menu.Item onClick={() => open("scheduled")}>{t("scheduledTasks")}</Menu.Item>
									)}
									{view ? null : <Menu.Item onClick={() => open("view")}>{t("customView")}</Menu.Item>}
								</Menu.Popup>
							</Menu.Positioner>
						</Menu.Portal>
					</Menu.Root>
				)}
			</div>
			<span className={styles.grow} />
			{narrow ? null : (
				<IconButton
					aria-label={t(pane.wide ? "shrink" : "expand")}
					density="compact"
					hierarchy="tertiary"
					onClick={() => onPane({ wide: !pane.wide })}
				>
					{pane.wide ? <CompressIcon /> : <OpenInFullIcon />}
				</IconButton>
			)}
			<IconButton aria-label={t("closePane")} density="compact" hierarchy="tertiary" onClick={onClose}>
				<CloseSmallIcon />
			</IconButton>
		</header>
	);
}

const NARROWEST = 320;

/** The pane's edge: dragged, or moved with the arrow keys. */
function Splitter({ size, onSize }: { readonly size: number; readonly onSize: (size: number) => void }) {
	const { t } = useMessages(messages);
	const bounded = (wanted: number) => Math.round(Math.min(Math.max(wanted, NARROWEST), window.innerWidth * 0.7));
	return (
		// biome-ignore lint/a11y/useSemanticElements: a focusable splitter; hr takes no focus or keys
		<div
			aria-label={t("resizePane")}
			aria-orientation="vertical"
			aria-valuemin={NARROWEST}
			aria-valuenow={size}
			className={styles.splitter}
			onKeyDown={(event) => {
				const step = event.key === "ArrowLeft" ? 24 : event.key === "ArrowRight" ? -24 : 0;
				if (step !== 0) onSize(bounded(size + step));
			}}
			onPointerDown={(event) => {
				event.currentTarget.setPointerCapture(event.pointerId);
				event.preventDefault();
			}}
			onPointerMove={(event) => {
				if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
				const project = event.currentTarget.parentElement!.getBoundingClientRect();
				onSize(bounded(project.right - event.clientX));
			}}
			role="separator"
			tabIndex={0}
		/>
	);
}
