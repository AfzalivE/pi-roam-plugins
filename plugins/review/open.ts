// Opening a repository: one request for its commits, and the files and diffs of the tab picked last, kept in `Reads`.
import type { Context } from "@earendil-works/pi-roam/v1";
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import type { Repo } from "./base-picker.tsx";
import type { RepoRead, Scope } from "./contract.ts";
import type { Reads } from "./reads.ts";

/** The tab picked last in this browser, in any repository. */
const SCOPE_KEY = "afzal.review.scope";

export const loadScope = (): Scope => (localStorage.getItem(SCOPE_KEY) === "branch" ? "branch" : "uncommitted");

export const saveScope = (scope: Scope) => localStorage.setItem(SCOPE_KEY, scope);

export async function openRepository(
	repo: Repo,
	reads: Reads,
	at: LocationInput,
	base: string | undefined,
	ctx: Context,
): Promise<RepoRead> {
	const answer = await repo.open({ at, scope: loadScope(), ...(base === undefined ? {} : { base }) }, ctx);
	reads.clear();
	if (answer.kind === "repository" && answer.listing !== null)
		reads.put(answer.listing.range, answer.seen, answer.listing.listing);
	reads.opened.set(base ?? "", answer);
	return answer;
}
