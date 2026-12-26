// Which pull requests make up a branch's stack, from what `gh pr list --json` printed.
import type { PullRequest } from "./contract.ts";

/** The fields asked of `gh`. */
export const FIELDS = "number,title,state,isDraft,headRefName,baseRefName,url";

/** A pull request as `gh` prints it. */
export type Pull = {
	readonly number: number;
	readonly title: string;
	readonly state: string;
	readonly isDraft: boolean;
	readonly headRefName: string;
	readonly baseRefName: string;
	readonly url: string;
};

/**
 * The stack of `branch`: the pull requests it is based on (down to the default branch), its own, then those based on it.
 * Bottom to top.
 */
export function stackOf(pulls: readonly Pull[], branch: string): PullRequest[] {
	// One per head branch: an open one, else the newest.
	const byHead = new Map<string, Pull>();
	for (const pull of pulls) {
		const best = byHead.get(pull.headRefName);
		if (best === undefined || rank(pull) > rank(best)) byHead.set(pull.headRefName, pull);
	}
	// Only a branch with a pull request is in a stack: the default branch would collect them all.
	if (!byHead.has(branch)) return [];
	const seen = new Set<string>();
	const below: Pull[] = [];
	for (let pull = byHead.get(branch); pull && !seen.has(pull.headRefName); pull = byHead.get(pull.baseRefName)) {
		seen.add(pull.headRefName);
		below.unshift(pull);
	}
	const above: Pull[] = [];
	const bases = [branch];
	for (const base of bases) {
		for (const pull of byHead.values()) {
			if (pull.baseRefName !== base || seen.has(pull.headRefName)) continue;
			seen.add(pull.headRefName);
			above.push(pull);
			bases.push(pull.headRefName);
		}
	}
	return [...below, ...above].map((pull) => ({
		number: pull.number,
		title: pull.title,
		url: pull.url,
		state: stateOf(pull),
		current: pull.headRefName === branch,
	}));
}

const rank = (pull: Pull) => (pull.state === "OPEN" ? 1e9 : 0) + pull.number;

function stateOf(pull: Pull): PullRequest["state"] {
	if (pull.state === "MERGED") return "merged";
	if (pull.state === "CLOSED") return "closed";
	return pull.isDraft ? "draft" : "open";
}
