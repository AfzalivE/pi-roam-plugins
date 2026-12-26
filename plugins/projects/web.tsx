// The Projects plugin on the page: the project's look, the app and its tile, the cards and requests of its tools, and
// the notices.
import { defineFacet, sessionOf, Translations } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	appView,
	homePath,
	LayersIcon,
	navigate,
	pageHold,
	requestForm,
	thingPage,
	useMessages,
	workspacePage,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions } from "@earendil-works/pi-roam/v1/web/coding";
import { type HomeTileProps, homePart, type PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { entryRenderer, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { useLayoutEffect } from "react";
import { ProjectsAppView } from "./app.tsx";
import { Brief, CrossingForm, News, NoteEntry, QuestionForm, SetupCard, StartCard, SuggestCard } from "./cards.tsx";
import {
	Crossing,
	HubKind,
	Note,
	Project,
	ProjectsApp,
	Question,
	SETUP_TOOL,
	START_TOOL,
	SUGGEST_TOOL,
	ThreadBrief,
	ThreadNews,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { ProjectNotices } from "./notify.tsx";
import { projectsPlugin } from "./plugin.ts";
import { projectRoute } from "./route.ts";

export default defineFacet((_host, self) => {
	workspacePage(self, Project, { title: messages.message("project"), icon: LayersIcon });
	thingPage(self, HubKind, { title: messages.message("hub"), icon: LayersIcon, views: [], configuration: true });
	appView(self, {
		id: ProjectsApp,
		title: messages.message("app"),
		icon: LayersIcon,
		component: ProjectsAppView,
		route: projectRoute,
	});
	homePart(self, { slot: "tile", part: projectsPlugin.id("tile"), component: ProjectsTile });
	pageHold(self, ProjectNotices);

	toolCard(self, START_TOOL, {
		describe: () => ({ kind: "agent", verb: messages.message("cardStarted") }),
		running: () => ({ kind: "agent", verb: messages.message("cardStarting") }),
		standalone: true,
		item: StartCard,
	});
	toolCard(self, SUGGEST_TOOL, {
		describe: () => ({ kind: "agent", verb: messages.message("suggested") }),
		standalone: true,
		item: SuggestCard,
	});
	toolCard(self, SETUP_TOOL, {
		describe: () => ({ kind: "agent", verb: messages.message("setup") }),
		standalone: true,
		item: SetupCard,
	});
	for (const [tool, words] of Object.entries(TOOL_WORDS))
		toolCard(self, tool, { describe: () => ({ kind: "agent", verb: messages.message(words) }) });
	entryRenderer(self, ThreadNews, News);
	entryRenderer(self, ThreadBrief, Brief);
	entryRenderer(self, Note, NoteEntry);
	requestForm(self, Question, QuestionForm);
	requestForm(self, Crossing, CrossingForm);
	self.contribute(CodingRailActions, [
		{
			id: projectsPlugin.id("continue"),
			title: messages.message("continueNew"),
			order: 72,
			icon: LayersIcon,
			appliesTo: (row) => row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name,
			run: async (row) =>
				navigate(homePath(projectRoute.format({ kind: "from", session: sessionOf(row.workspace) }), ProjectsApp)),
		},
	]);
	self.contribute(Translations, messages.translations);
});

/** The other tools' lines in a conversation. */
const TOOL_WORDS = {
	update_progress: "cardProgress",
	ask_user: "cardAsked",
	share_file: "cardShared",
	remember: "cardRemembered",
	write_memory: "cardRemembered",
	read_memory: "cardReadMemory",
	message_thread: "cardMessaged",
	read_thread: "cardRead",
	list_threads: "cardListed",
	stop_thread: "cardStopped",
	resolve_threads: "cardResolved",
	schedule_task: "cardScheduled",
	change_schedule: "cardScheduled",
	list_schedules: "cardScheduled",
	update_project: "cardProject",
	list_projects: "cardOthers",
	message_project: "cardCrossed",
	read_project: "cardReadOther",
} as const;

const GLYPH: PixelGlyph = {
	columns: 5,
	cells: [
		[0, 2, "coral"],
		[1, 1, "blue"],
		[1, 3, "blue"],
		[2, 0, "blue"],
		[2, 2, "coral"],
		[2, 4, "blue"],
	],
};

function ProjectsTile({ onTile }: HomeTileProps) {
	const { t } = useMessages(messages);
	const title = t("app");
	useLayoutEffect(() => onTile({ title, glyph: GLYPH, path: homePath([], ProjectsApp) }), [onTile, title]);
	return null;
}
