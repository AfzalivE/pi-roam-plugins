// What a project's page draws from: its hub, its sessions' rows and the requests open in them, joined once.
import {
	idOf,
	type RequestId,
	RequestInbox,
	type SelectionRow,
	type SessionId,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ROOT_MAIN, type SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import { type Held, useHeld, useSelection, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAsked } from "../shared/use-asked.ts";
import { type HubId, HubKind, ProjectSessions, type ProjectSettings, type ThreadRow } from "./contract.ts";
import { type Group, groupOf } from "./state.ts";

const READ = ["settings", "threads", "schedules", "memory"] as const;
export type HubHeld = Held<typeof HubKind.contract, typeof READ>;

export type Thread = {
	readonly session: SessionId;
	readonly name: string;
	readonly main: ConversationKey;
	readonly row: ThreadRow;
	readonly group: Group;
	readonly running: boolean;
	readonly failure: string | undefined;
	readonly touchedAt: number;
	/** Requests a person may answer now, its own questions among them. */
	readonly requests: readonly RequestId[];
};

export type ProjectModel = {
	readonly project: WorkspaceId;
	/** The place the project is in. */
	readonly parent: WorkspaceId;
	readonly hub: HubHeld;
	readonly settings: ProjectSettings;
	readonly coordinator:
		| {
				readonly session: SessionId;
				readonly main: ConversationKey;
				readonly running: boolean;
				readonly fresh: boolean;
		  }
		| undefined;
	readonly threads: readonly Thread[];
	/** Requests open in the coordinator's own conversation show there; these are the threads'. */
	readonly waiting: readonly Thread[];
};

export type ModelHold =
	| { readonly kind: "loading" }
	| { readonly kind: "gone" }
	| { readonly kind: "failed"; readonly error: string }
	| { readonly kind: "ready"; readonly model: ProjectModel };

const NO_REQUESTS: readonly RequestId[] = [];

/** The project at `project`, followed. */
export function useProject(project: WorkspaceId, parent: WorkspaceId): ModelHold {
	const things = useThings(project, { kind: HubKind });
	const row = things.kind === "ready" ? things.rows.find((one) => one.from === null) : undefined;
	const id = row === undefined ? undefined : (idOf(HubKind, row) as HubId | undefined);
	const hub = useThing(HubKind, project, id, READ);
	const sessions = useSelection(ProjectSessions, { workspace: project });
	const requests = useRequests();
	const now = useMinute();
	// Every session of the project, however many pages.
	const more = sessions.kind === "ready" && sessions.moreAfter ? sessions.more : undefined;
	useAsked(more === undefined ? undefined : `${sessions.kind === "ready" ? sessions.rows.length : 0}`, async (ctx) =>
		more?.(ctx),
	);
	return useMemo((): ModelHold => {
		if (things.kind === "unavailable" || hub.kind === "unavailable") return { kind: "gone" };
		if (things.kind === "failed") return { kind: "failed", error: things.error };
		if (hub.kind === "failed") return { kind: "failed", error: hub.error };
		if (sessions.kind === "failed") return { kind: "failed", error: sessions.error };
		if (hub.kind !== "ready" || sessions.kind !== "ready") return { kind: "loading" };
		const { settings, threads } = hub.held.data;
		const rows = new Map<string, SelectionRow>(sessions.rows.map((one) => [one.row, one]));
		const coordinator = rows.get(settings.coordinator);
		const joined = threads.flatMap((thread) => {
			const session = rows.get(thread.session);
			// Archived sessions are no rows: out of the project's sight until restored.
			return session === undefined
				? []
				: [joinedThread(thread, session, requests.get(thread.session) ?? NO_REQUESTS, now)];
		});
		return {
			kind: "ready",
			model: {
				project,
				parent,
				hub: hub.held,
				settings,
				coordinator:
					coordinator === undefined
						? undefined
						: {
								session: sessionOf(coordinator.row as WorkspaceId),
								main: summaryOf(coordinator)?.main ?? ROOT_MAIN,
								running: summaryOf(coordinator)?.run === "busy",
								// Nothing answered yet: its start shows.
								fresh:
									(summaryOf(coordinator)?.answeredAt ?? 0) === 0 && summaryOf(coordinator)?.run !== "busy",
							},
				threads: joined,
				waiting: joined.filter((thread) => thread.requests.length > 0),
			},
		};
	}, [things, hub, sessions, requests, project, parent, now]);
}

const summaryOf = (row: SelectionRow) => row.summary as SessionSummary | null;

function joinedThread(row: ThreadRow, session: SelectionRow, requests: readonly RequestId[], now: number): Thread {
	const summary = summaryOf(session);
	const due = row.remindAt > 0 && row.remindAt <= now;
	return {
		session: row.session,
		name: session.name,
		main: summary?.main ?? ROOT_MAIN,
		row,
		group: groupOf({
			run: summary?.run ?? "idle",
			resolved: row.resolved,
			waiting: row.question !== "" || requests.length > 0 || due,
			pull: row.pull,
		}),
		running: summary?.run === "busy",
		failure: summary?.run === "failed" ? (summary.reason ?? "") : undefined,
		touchedAt: session.touchedAt,
		requests,
	};
}

/** The requests open for the reader, by the session that asked. */
function useRequests(): ReadonlyMap<string, readonly RequestId[]> {
	const inbox = useHeld(RequestInbox, {}, ["revision"]);
	const held = inbox.kind === "ready" ? inbox.held : undefined;
	const asked = useAsked(held && `${held.data.revision}`, (ctx) => held!.plain.actionablePage({ limit: 100 }, ctx));
	const page = asked.kind === "ready" ? asked.value : undefined;
	return useMemo(() => {
		const bySession = new Map<string, RequestId[]>();
		for (const { request, conversation } of page?.rows ?? []) {
			if (conversation === undefined) continue;
			bySession.set(conversation.session, [...(bySession.get(conversation.session) ?? []), request]);
		}
		return bySession;
	}, [page]);
}

/** The time, anew each half minute: what a reminder is due by. */
function useMinute(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}

/** What the project's page gives the cards in its conversations; none where a session shows outside of it. */
export type ProjectPage = {
	readonly model: ProjectModel;
	readonly openThread: (session: SessionId) => void;
	readonly openFile: (path: string, thread?: SessionId) => void;
	/** Puts words into the coordinator's composer. */
	readonly draft: (text: string) => void;
};
export const ProjectContext = createContext<ProjectPage | undefined>(undefined);
export const useProjectPage = () => useContext(ProjectContext);
