// Which group a thread is in, from what is known of it. Pure: the page and the coordinator's tools share it.

/** The groups, in the order the Threads tab shows them. */
export const GROUPS = ["review", "waiting", "working", "landing", "idle", "resolved"] as const;
export type Group = (typeof GROUPS)[number];

/** A thread's pull request as `gh` last said. */
export type PullState = {
	readonly state: "open" | "merged" | "closed";
	readonly draft: boolean;
	readonly approved: boolean;
	/** Auto-merge is on, or it is in the merge queue. */
	readonly merging: boolean;
};

export type ThreadFacts = {
	readonly run: "idle" | "busy" | "failed" | "stopped";
	readonly resolved: boolean;
	/** It asked something, a request of it is open, or its reminder is due. */
	readonly waiting: boolean;
	readonly pull: PullState | null;
};

export function groupOf({ run, resolved, waiting, pull }: ThreadFacts): Group {
	if (resolved) return "resolved";
	if (waiting || run === "failed") return "waiting";
	if (run === "busy") return "working";
	if (pull?.state === "open") {
		if (pull.approved && pull.merging) return "landing";
		if (!pull.draft) return "review";
	}
	return "idle";
}

/** How long a thread stays quiet before it resolves by itself. */
export const RESOLVE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether a quiet thread is done: its pull request merged, or nothing for a week. */
export function resolvesItself(facts: ThreadFacts, quietSince: number, now: number): boolean {
	const group = groupOf(facts);
	if (group === "idle" && facts.pull?.state === "merged") return true;
	return group === "idle" && facts.run === "idle" && now - quietSince > RESOLVE_AFTER_MS;
}
