// Names only this plugin's own facets share.
import { BoardKind } from "@earendil-works/pi-roam/v1/canvas";
import { WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { projectsPlugin } from "./plugin.ts";

/** Every session the reader is let in on, the last worked in first: what a project may go on with. */
export const AllSessions = projectsPlugin.selection("all-sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** What a project's Custom view may show: every document, widget and board made in it, the newest first. */
export const ProjectThings = projectsPlugin.selection("things", {
	kinds: [DocumentKind, WidgetKind, BoardKind],
	depth: "everything",
	sort: [{ by: "madeAt", dir: "desc" }],
});
