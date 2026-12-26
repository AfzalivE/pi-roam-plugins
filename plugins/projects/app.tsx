// The Projects app: every project at its start, a project's page at one, and a thread's address as that thread in its
// project's pane.
import { PI_WORKSPACE, Pi, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { AppCannotShow, type AppProps, HostedView, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { Browse, Rail } from "./browse.tsx";
import { Project, ProjectsApp } from "./contract.ts";
import { ProjectScreen } from "./project-page.tsx";
import styles from "./projects.module.css";
import type { Place } from "./route.ts";

export function ProjectsAppView({ path, focus, route }: AppProps<Place>) {
	const narrow = useNarrowViewport();
	const index = path.findLastIndex((row) => row.kind === Project.name);
	const project = path[index];
	const last = path.at(-1);
	const session =
		(focus === null || focus.kind === "workspace") &&
		last?.kind === SessionWorkspace.name &&
		index === path.length - 2
			? sessionOf(last.workspace)
			: undefined;
	// A thread's own address: the project with the thread open. The coordinator's opens the project as it is.
	const shown = useMemo(
		() =>
			session !== undefined && route.value.kind === "tab" && route.value.tab === "threads"
				? { ...route, value: { kind: "thread", session } as const }
				: route,
		[route, session],
	);
	const parent = path[index - 1]?.workspace ?? PI_WORKSPACE;
	// The focus is none at the app's own root: a project it opens with, or the start.
	const atPlace = focus === null || focus.kind === "workspace";
	const atStart = atPlace && (last === undefined || last.kind === Pi.name);
	const body =
		project !== undefined && (session !== undefined || (atPlace && last === project)) ? (
			<ProjectScreen
				key={project.workspace}
				name={project.name}
				parent={parent}
				project={project.workspace}
				route={shown}
			/>
		) : atStart ? (
			<Browse route={route} />
		) : project !== undefined && focus !== null ? (
			<HostedView
				onPiece={(piece, how) =>
					how === "push" ? route.go({ kind: "inner" }, piece) : route.replace({ kind: "inner" }, piece)
				}
				piece={route.inner}
				target={focus}
			/>
		) : (
			<AppCannotShow app={ProjectsApp} target={focus!} />
		);
	return (
		<div className={styles.app}>
			{narrow ? null : <Rail project={project?.workspace as WorkspaceId | undefined} />}
			<main className={styles.body}>{body}</main>
		</div>
	);
}
