// The app's start: every project as a card, the pinned ones first, the archived ones last; and the rail beside a
// project, the same projects as links.
import { Button, IconButton, Search } from "@earendil-works/elanor-react";
import {
	type ArchivedRow,
	PI_WORKSPACE,
	type SelectionRow,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	CheckIcon,
	ErrorLine,
	Menu,
	MoreHorizIcon,
	SearchIcon,
	UnarchiveIcon,
	useAction,
	useArchived,
	useHost,
	useLinks,
	useMessages,
	usePopup,
	useSelection,
	useSheet,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import { AllProjects, Project, type ProjectSummary, ProjectsApp } from "./contract.ts";
import { ProjectIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import { NewProject } from "./new-project.tsx";
import styles from "./projects.module.css";
import { type Place, START } from "./route.ts";

const LOOK: ProjectSummary = {
	icon: "project",
	color: "none",
	pinned: false,
	paused: false,
	notify: "nothing",
	waiting: 0,
	unread: 0,
	working: 0,
	told: 0,
};
export const summaryOf = (row: SelectionRow): ProjectSummary => ({
	...LOOK,
	...(row.summary as ProjectSummary | null),
});

export function Browse({ route }: { readonly route: ViewRoute<Place> }) {
	const { t, locale } = useMessages(messages);
	const projects = useSelection(AllProjects, { workspace: PI_WORKSPACE });
	const archived = useArchived(PI_WORKSPACE);
	const links = useLinks();
	const action = useAction();
	const sheet = useSheet();
	const from = route.value.kind === "from" ? route.value.session : undefined;
	const sort = usePopup();
	const [query, setQuery] = useState<string>();
	const [byName, setByName] = useState(false);
	const wanted = (query ?? "").trim().toLowerCase();
	const rows =
		projects.kind === "ready" ? projects.rows.filter(({ name }) => name.toLowerCase().includes(wanted)) : [];
	const sorted = byName ? [...rows].sort((a, b) => a.name.localeCompare(b.name, locale)) : rows;
	const pinned = sorted.filter((row) => summaryOf(row).pinned);
	const others = sorted.filter((row) => !summaryOf(row).pinned);
	const gone =
		archived.kind === "ready"
			? archived.rows.filter((row) => row.kind === Project.name && row.name.toLowerCase().includes(wanted))
			: [];
	return (
		<div className={styles.browse} data-projects-browse="">
			<header className={styles.browseHead}>
				<h1>{t("app")}</h1>
				<span className={styles.grow} />
				{query === undefined ? (
					<IconButton aria-label={t("searchProjects")} hierarchy="tertiary" onClick={() => setQuery("")}>
						<SearchIcon />
					</IconButton>
				) : (
					<Search
						aria-label={t("searchProjects")}
						autoFocus
						onBlur={() => (query === "" ? setQuery(undefined) : undefined)}
						onChange={(event) => setQuery(event.currentTarget.value)}
						placeholder={t("searchProjects")}
						value={query}
					/>
				)}
				<Menu.Root popup={sort}>
					<Menu.Trigger
						render={
							<IconButton aria-label={t("sortBy")} hierarchy="tertiary">
								<MoreHorizIcon />
							</IconButton>
						}
					/>
					<Menu.Portal>
						<Menu.Positioner align="end" sideOffset={4}>
							<Menu.Popup>
								<Menu.Item icon={byName ? <span /> : <CheckIcon />} onClick={() => setByName(false)}>
									{t("byActivity")}
								</Menu.Item>
								<Menu.Item icon={byName ? <CheckIcon /> : <span />} onClick={() => setByName(true)}>
									{t("byName")}
								</Menu.Item>
							</Menu.Popup>
						</Menu.Positioner>
					</Menu.Portal>
				</Menu.Root>
				<Button data-projects-make="" iconStart={<AddIcon />} onClick={() => sheet.open("new")}>
					{t("newProject")}
				</Button>
			</header>
			<ErrorLine text={projects.kind === "failed" ? projects.error : action.error} />
			{projects.kind === "ready" && projects.rows.length === 0 && gone.length === 0 ? (
				<div className={styles.empty}>
					<strong>{t("noProjects")}</strong>
					<p>{t("noProjectsText")}</p>
				</div>
			) : null}
			<Cards rows={pinned} title={t("pinned")} />
			<Cards rows={others} title={t(pinned.length === 0 ? "app" : "otherProjects")} />
			{projects.kind === "ready" && projects.moreAfter ? (
				<Button
					hierarchy="tertiary"
					onClick={() => action.run((ctx) => projects.more(ctx))}
					pending={action.pending}
				>
					{t("more")}
				</Button>
			) : null}
			{gone.length === 0 ? null : (
				<section>
					<h2>{t("archived")}</h2>
					<div className={styles.cards}>
						{gone.map((row) => (
							<ArchivedCard key={row.workspace} row={row} />
						))}
					</div>
				</section>
			)}
			{sheet.isOpen("new") || from !== undefined ? (
				<NewProject
					first={projects.kind === "ready" && projects.rows.length === 0 && gone.length === 0}
					from={from}
					onClose={() => (from === undefined ? sheet.close() : route.replace(START))}
					onMade={(workspace) => {
						if (from === undefined) sheet.close();
						links.open({ kind: "workspace", workspace }, { kind: "app", app: ProjectsApp });
					}}
				/>
			) : null}
		</div>
	);
}

function Cards({ rows, title }: { readonly rows: readonly SelectionRow[]; readonly title: string }) {
	const links = useLinks();
	if (rows.length === 0) return null;
	return (
		<section>
			<h2>{title}</h2>
			<div className={styles.cards}>
				{rows.map((row) => {
					const summary = summaryOf(row);
					return (
						<a
							className={styles.projectCard}
							data-projects-card={row.row}
							href={links.href({ kind: "workspace", workspace: row.row as WorkspaceId })}
							key={row.row}
						>
							<ProjectIcon color={summary.color} icon={summary.icon} tile />
							<span className={styles.grow}>
								<strong>{row.name}</strong>
								<TimeAgo at={row.touchedAt} className={styles.muted} />
							</span>
							<Attention summary={summary} />
						</a>
					);
				})}
			</div>
		</section>
	);
}

/** What waits in a project: a count, or a dot for news. */
export function Attention({ summary }: { readonly summary: ProjectSummary }) {
	const { t } = useMessages(messages);
	if (summary.waiting > 0)
		return (
			<span aria-label={t("waitingCount", summary.waiting)} className={styles.count} role="img">
				{summary.waiting}
			</span>
		);
	return summary.unread > 0 ? <span aria-label={t("unread")} className={styles.unread} role="img" /> : null;
}

function ArchivedCard({ row }: { readonly row: ArchivedRow }) {
	const { t } = useMessages(messages);
	const host = useHost();
	const action = useAction();
	const restore = () =>
		action.run((ctx) =>
			host.root(async (scope) => {
				const move = withTicks(await scope.get(Workspace, { workspace: row.parent }), "move");
				if (move === undefined) throw new Error(t("mayNot"));
				await move.archiveWorkspace({ workspace: row.workspace, archived: false }, scope);
			}, ctx),
		);
	return (
		<div className={styles.projectCard} data-archived="">
			<span className={styles.grow}>
				<strong>{row.name}</strong>
				<ErrorLine text={action.error} />
			</span>
			<Button
				density="compact"
				hierarchy="tertiary"
				iconStart={<UnarchiveIcon />}
				onClick={restore}
				pending={action.pending}
			>
				{t("unarchive")}
			</Button>
		</div>
	);
}

/** The projects beside the one shown. */
export function Rail({ project }: { readonly project: WorkspaceId | undefined }) {
	const { t } = useMessages(messages);
	const projects = useSelection(AllProjects, { workspace: PI_WORKSPACE, screen: "afzal.projects.rail" });
	const links = useLinks();
	const rows = projects.kind === "ready" ? projects.rows : [];
	const part = (title: string, shown: readonly SelectionRow[]) =>
		shown.length === 0 ? null : (
			<section>
				<h2 className={styles.railHead}>{title}</h2>
				{shown.map((row) => {
					const summary = summaryOf(row);
					return (
						<a
							aria-current={row.row === project ? "page" : undefined}
							className={styles.railRow}
							href={links.href({ kind: "workspace", workspace: row.row as WorkspaceId })}
							key={row.row}
						>
							<ProjectIcon color={summary.color} icon={summary.icon} />
							<span className={styles.railName}>{row.name}</span>
							<Attention summary={summary} />
						</a>
					);
				})}
			</section>
		);
	return (
		<nav aria-label={t("app")} className={styles.rail}>
			<a
				aria-current={project === undefined ? "page" : undefined}
				className={styles.railRow}
				href={`/?app=${ProjectsApp}`}
			>
				<ProjectIcon color="none" icon="project" />
				<span className={styles.railName}>{t("app")}</span>
			</a>
			{part(
				t("pinned"),
				rows.filter((row) => summaryOf(row).pinned),
			)}
			{part(
				t("otherProjects"),
				rows.filter((row) => !summaryOf(row).pinned),
			)}
		</nav>
	);
}
