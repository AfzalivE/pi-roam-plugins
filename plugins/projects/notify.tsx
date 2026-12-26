// Tells the person outside the page what happened in their projects, as each project's settings say: a page hold, so it
// works whatever the page shows. Nothing while they look at that project.
import { PI_WORKSPACE, type SelectionRow, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useLinks, useMessages, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useEffect, useRef } from "react";
import { summaryOf } from "./browse.tsx";
import { AllProjects, type ProjectSummary } from "./contract.ts";
import { messages } from "./messages.ts";

export function ProjectNotices() {
	const { t } = useMessages(messages);
	const projects = useSelection(AllProjects, { workspace: PI_WORKSPACE, screen: "afzal.projects.notices" });
	const rows = projects.kind === "ready" ? projects.rows : undefined;
	const links = useLinks();
	const route = useRoute();
	const at = route.kind === "target" && route.target.kind === "workspace" ? route.target.workspace : undefined;
	const before = useRef<ReadonlyMap<string, ProjectSummary>>(undefined);
	useEffect(() => {
		if (rows === undefined) return;
		const known = before.current;
		before.current = new Map(rows.map((row) => [row.row, summaryOf(row)]));
		// What was there when the page came is no news.
		if (known === undefined || !("Notification" in window) || Notification.permission !== "granted") return;
		for (const row of rows) {
			const was = known.get(row.row);
			const why = was === undefined ? undefined : newsOf(was, summaryOf(row));
			if (why === undefined || (at === row.row && document.hasFocus())) continue;
			tell(row, t(why), () => links.open({ kind: "workspace", workspace: row.row as WorkspaceId }));
		}
	}, [rows, at, links, t]);
	return null;
}

/** What is worth telling between two looks at a project; `undefined`: nothing its settings ask for. */
export function newsOf(was: ProjectSummary, now: ProjectSummary): "noticeNeeds" | "noticeNews" | undefined {
	if (now.notify === "nothing") return undefined;
	if (now.waiting > was.waiting) return "noticeNeeds";
	if (now.notify !== "needs-you" && now.told > was.told) return "noticeNews";
	return now.notify === "all" && now.unread > was.unread ? "noticeNews" : undefined;
}

function tell(row: SelectionRow, body: string, open: () => void) {
	const notice = new Notification(row.name, { body, tag: `afzal.projects:${row.row}` });
	notice.onclick = () => {
		window.focus();
		open();
		notice.close();
	};
}
