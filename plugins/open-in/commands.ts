import { type Command, FolderOpenIcon, SettingsIcon } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { openInPlugin } from "./plugin.ts";

/** Open in…: a page of the apps. */
export const OpenInApp: Command = {
	id: openInPlugin.id("show"),
	title: messages.message("openInCommand"),
	icon: FolderOpenIcon,
};

/** Open in: Customize apps…: the editor. */
export const CustomizeApps: Command = {
	id: openInPlugin.id("customize"),
	title: messages.message("customizeCommand"),
	icon: SettingsIcon,
};
