// A thread's menu, and the sheets it opens.
import { Button, IconButton, Input, Stack } from "@earendil-works/elanor-react";
import { type EpochMs, NO_TIME, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	CheckIcon,
	ConfirmSheet,
	DeleteIcon,
	EditIcon,
	ErrorLine,
	HistoryIcon,
	KeepIcon,
	KeepOffIcon,
	ManageDialog,
	Menu,
	MoreHorizIcon,
	OpenInNewIcon,
	PersonAddIcon,
	RedoIcon,
	SheetFrame,
	StopCircleIcon,
	useAction,
	useLinks,
	useMessages,
	usePopup,
	useSheet,
	useWorkspace,
	VisibilityOffIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { messages } from "./messages.ts";
import type { ProjectModel, Thread } from "./model.ts";
import styles from "./projects.module.css";

const NO_READ = [] as const;

export function ThreadMenu({
	thread,
	model,
	onGone,
}: {
	readonly thread: Thread;
	readonly model: ProjectModel;
	readonly onGone?: () => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const sheet = useSheet();
	const links = useLinks();
	const action = useAction(model.hub);
	const steer = model.hub.can.steer;
	const { session, row } = thread;
	const mark = (fields: { resolved?: boolean; pinned?: boolean; unread?: boolean; remindAt?: EpochMs }) =>
		void action.overlap((ctx) => steer!.mark({ sessions: [session], ...fields }, ctx));
	return (
		<>
			<Menu.Root popup={popup}>
				<Menu.Trigger
					render={
						<IconButton aria-label={t("threadMenu", thread.name)} density="compact" hierarchy="tertiary">
							<MoreHorizIcon />
						</IconButton>
					}
				/>
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={4}>
						<Menu.Popup>
							<Menu.LinkItem
								closeOnClick
								href={links.href({ kind: "workspace", workspace: session })}
								icon={<OpenInNewIcon />}
								rel="noopener"
								target="_blank"
							>
								{t("openWindow")}
							</Menu.LinkItem>
							<Menu.Item icon={<PersonAddIcon />} onClick={() => sheet.open("share")}>
								{t("share")}
							</Menu.Item>
							{steer === undefined ? null : (
								<>
									<Menu.Separator />
									<Menu.Item icon={<VisibilityOffIcon />} onClick={() => mark({ unread: !row.unread })}>
										{t(row.unread ? "markRead" : "markUnread")}
									</Menu.Item>
									<Menu.Item icon={<EditIcon />} onClick={() => sheet.open("rename")}>
										{t("rename")}
									</Menu.Item>
									<Menu.Item
										icon={row.pinned ? <KeepOffIcon /> : <KeepIcon />}
										onClick={() => mark({ pinned: !row.pinned })}
									>
										{t(row.pinned ? "unpin" : "pin")}
									</Menu.Item>
									{row.remindAt === NO_TIME ? (
										<Menu.Item icon={<HistoryIcon />} onClick={() => sheet.open("remind")}>
											{t("remind")}
										</Menu.Item>
									) : (
										<Menu.Item icon={<HistoryIcon />} onClick={() => mark({ remindAt: NO_TIME })}>
											{t("remindOff")}
										</Menu.Item>
									)}
									<Menu.Item
										icon={row.resolved ? <RedoIcon /> : <CheckIcon />}
										onClick={() => mark({ resolved: !row.resolved })}
									>
										{t(row.resolved ? "reopen" : "resolve")}
									</Menu.Item>
									{thread.running ? <StopItem model={model} session={session} /> : null}
									<Menu.Separator />
									<Menu.Item icon={<DeleteIcon />} onClick={() => sheet.open("delete")}>
										{t("deleteThing")}
									</Menu.Item>
								</>
							)}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			{sheet.isOpen("share") ? <ManageDialog onClose={sheet.close} workspace={session} /> : null}
			{sheet.isOpen("rename") ? <RenameSheet name={thread.name} onClose={sheet.close} workspace={session} /> : null}
			{sheet.isOpen("remind") ? (
				<RemindSheet
					onClose={sheet.close}
					onPick={(remindAt) => {
						mark({ remindAt });
						sheet.close();
					}}
				/>
			) : null}
			{sheet.isOpen("delete") ? (
				<DeleteSheet
					name={thread.name}
					onClose={sheet.close}
					onGone={onGone}
					parent={model.project}
					text={t("deleteThreadText")}
					workspace={session}
				/>
			) : null}
		</>
	);
}

function StopItem({ model, session }: { readonly model: ProjectModel; readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const action = useAction(model.hub);
	return (
		<Menu.Item
			icon={<StopCircleIcon />}
			onClick={() => void action.overlap((ctx) => model.hub.can.steer!.stopThread({ session }, ctx))}
		>
			{t("stop")}
		</Menu.Item>
	);
}

export function RenameSheet({
	workspace,
	name,
	onClose,
}: {
	readonly workspace: WorkspaceId;
	readonly name: string;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const hold = useWorkspace(workspace, NO_READ);
	const rename = hold.kind === "ready" ? hold.held.can.rename : undefined;
	const action = useAction();
	const [draft, setDraft] = useState(name);
	const save = async () => {
		const result = await action.run((ctx) => rename!.setName({ name: draft.trim() }, ctx));
		if (result.kind === "done") onClose();
	};
	return (
		<SheetFrame onClose={onClose} title={t("rename")}>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					if (draft.trim() !== "" && rename !== undefined) void save();
				}}
			>
				<Stack align="stretch" gap="medium">
					<Input aria-label={t("name")} autoFocus maxLength={200} onValueChange={setDraft} value={draft} />
					<ErrorLine text={action.error} />
					<div className={styles.actions}>
						<Button hierarchy="secondary" onClick={onClose}>
							{t("cancel")}
						</Button>
						<Button disabled={draft.trim() === "" || rename === undefined} pending={action.pending} type="submit">
							{t("save")}
						</Button>
					</div>
				</Stack>
			</form>
		</SheetFrame>
	);
}

/** Deletes a workspace right below `parent` for good, once confirmed. */
export function DeleteSheet({
	parent,
	workspace,
	name,
	text,
	onClose,
	onGone,
}: {
	readonly parent: WorkspaceId;
	readonly workspace: WorkspaceId;
	readonly name: string;
	readonly text: string;
	readonly onClose: () => void;
	readonly onGone?: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const hold = useWorkspace(parent, NO_READ);
	const move = hold.kind === "ready" ? hold.held.can.move : undefined;
	return (
		<ConfirmSheet
			act={t("deleteThing")}
			onClose={onClose}
			onConfirm={async (ctx) => {
				if (move === undefined) throw new Error(t("mayNot"));
				await move.removeWorkspace({ workspace }, ctx);
				onGone?.();
			}}
			text={text}
			title={t("deleteTitle", name)}
		/>
	);
}

const HOUR = 3_600_000;

function RemindSheet({ onPick, onClose }: { readonly onPick: (at: EpochMs) => void; readonly onClose: () => void }) {
	const { t, locale } = useMessages(messages);
	const morning = (days: number) => {
		const date = new Date();
		date.setDate(date.getDate() + days);
		date.setHours(9, 0, 0, 0);
		return date.getTime();
	};
	const choices = [
		["remindHour", Date.now() + HOUR],
		["remindEvening", Date.now() + 4 * HOUR],
		["remindTomorrow", morning(1)],
		["remindWeek", morning(7)],
	] as const;
	const format = new Intl.DateTimeFormat(locale, { weekday: "short", hour: "numeric", minute: "2-digit" });
	return (
		<SheetFrame onClose={onClose} title={t("remind")}>
			<Stack align="stretch" gap="xSmall">
				{choices.map(([key, at]) => (
					<Button className={styles.choice} hierarchy="tertiary" key={key} onClick={() => onPick(at as EpochMs)}>
						{t(key)} · {format.format(at)}
					</Button>
				))}
			</Stack>
		</SheetFrame>
	);
}
