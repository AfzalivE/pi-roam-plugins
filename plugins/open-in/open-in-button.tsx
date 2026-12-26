// The title bar's Open in button: a menu of apps for the shown session's worktree, its commands, and the editor.
import { Button } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import {
	ErrorLine,
	FolderOpenIcon,
	KeyboardArrowDownIcon,
	Menu,
	SettingsIcon,
	useAction,
	useCommand,
	useHeld,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { CommandGroup, CommandItem, useCommandMenuQuery } from "@earendil-works/pi-roam/v1/web/commands";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useMemo, useState } from "react";
import { locationKey, useShownSession } from "../shared/shown-session.ts";
import { useAsked } from "../shared/use-asked.ts";
import { Editor } from "./app-editor.tsx";
import { AppIcon } from "./app-icon.tsx";
import { CustomizeApps, OpenInApp } from "./commands.ts";
import { type App, FINDER, OpenIn } from "./contract.ts";
import { messages } from "./messages.ts";
import { openInPlugin } from "./plugin.ts";

const NO_READ = [] as const;
const NO_APPS: readonly App[] = [];

/** The page hold: the button while a session shows. */
export function OpenInButton() {
	const session = useShownSession();
	return session === undefined ? null : <SessionOpenIn key={session} session={session} />;
}

function SessionOpenIn({ session }: { readonly session: SessionId }) {
	const where = useConversationLocation(session, undefined);
	if (where.kind !== "ready" || where.chosen === null) return null;
	return <FolderOpenIn at={where.chosen} key={locationKey(where.chosen)} session={session} />;
}

function FolderOpenIn({ session, at }: { readonly session: SessionId; readonly at: Location }) {
	const { t } = useMessages(messages);
	const hold = useHeld(OpenIn, { session }, NO_READ);
	const openIn = hold.kind === "ready" ? hold.held.plain : undefined;
	const [reads, setReads] = useState(0);
	const [editing, setEditing] = useState(false);
	const action = useAction();
	const listed = useAsked(openIn && `${reads}`, (ctx) => openIn!.apps({ at }, ctx));
	const file = listed.kind === "ready" && listed.value.kind === "apps" ? listed.value : undefined;
	const apps = useMemo(() => [...(file?.apps ?? NO_APPS), FINDER], [file]);
	const icons = useAsked(file && JSON.stringify(apps), async (ctx) => {
		const found = await openIn!.icons({ at, apps }, ctx);
		return new Map(apps.map((app, index) => [app.name, found[index]]));
	});
	const iconOf = (app: App) => (icons.kind === "ready" ? icons.value.get(app.name) : undefined);
	const opened = usePopup();
	// Opening the menu reads the file again: it may be edited by hand. The spread keeps the popup's link to its overlay.
	const popup = useMemo<typeof opened>(
		() => ({
			...opened,
			onOpenChange: (next, details) => {
				if (next) setReads((count) => count + 1);
				opened.onOpenChange(next, details);
			},
		}),
		[opened],
	);
	useCommand(
		OpenInApp,
		file && openIn
			? () => ({
					page: <AppChoices apps={apps} onPick={(app) => action.run((ctx) => openIn.open({ at, app }, ctx))} />,
				})
			: undefined,
	);
	useCommand(CustomizeApps, file ? () => setEditing(true) : undefined);
	if (openIn === undefined || file === undefined) return null;
	// The menu stays until the app opened, so a failure shows in it.
	const open = async (app: App) => {
		const result = await action.run((ctx) => openIn.open({ at, app: app.name }, ctx));
		if (result.kind === "done") opened.onOpenChange(false);
	};
	const problem = action.error ?? (file.problem || undefined);
	return (
		<>
			<TitleBarItem id={openInPlugin.id("button")}>
				<Menu.Root popup={popup}>
					<Menu.Trigger
						data-open-in=""
						render={
							<Button hierarchy="tertiary" iconEnd={<KeyboardArrowDownIcon />} iconStart={<FolderOpenIcon />} />
						}
					>
						{t("openIn")}
					</Menu.Trigger>
					<Menu.Portal>
						<Menu.Positioner align="end" sideOffset={4}>
							<Menu.Popup data-open-in-menu="">
								{apps.map((app) => (
									<Menu.Item
										closeOnClick={false}
										disabled={action.pending}
										icon={<AppIcon src={iconOf(app)} />}
										key={app.name}
										onClick={() => void open(app)}
									>
										{app.name}
									</Menu.Item>
								))}
								<ErrorLine text={problem} />
								<Menu.Separator />
								<Menu.Item icon={<SettingsIcon />} onClick={() => setEditing(true)}>
									{t("customize")}
								</Menu.Item>
							</Menu.Popup>
						</Menu.Positioner>
					</Menu.Portal>
				</Menu.Root>
			</TitleBarItem>
			{editing ? (
				<Editor
					at={at}
					file={file}
					iconOf={iconOf}
					onChanged={() => setReads((count) => count + 1)}
					onClose={() => setEditing(false)}
					openIn={openIn}
				/>
			) : null}
		</>
	);
}

/** The command menu's page of apps matching the query. */
function AppChoices({
	apps,
	onPick,
}: {
	readonly apps: readonly App[];
	readonly onPick: (app: string) => Promise<unknown>;
}) {
	const query = useCommandMenuQuery().trim().toLowerCase();
	return (
		<CommandGroup title={messages.message("openIn")}>
			{apps
				.filter((app) => app.name.toLowerCase().includes(query))
				.map((app) => (
					<CommandItem key={app.name} onPick={() => onPick(app.name)} title={app.name} />
				))}
		</CommandGroup>
	);
}
