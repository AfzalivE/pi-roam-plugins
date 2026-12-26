// A session's pull requests: the branch its folder is on, and that branch's stack, read anew at each call.
import {
	arr,
	bool,
	int,
	method,
	nul,
	obj,
	oneOf,
	Server,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { branchPrsPlugin } from "./plugin.ts";

/** A pull request of a stack; `current`: the asked branch's own. */
export const PullRequest = obj({
	number: int(),
	title: str(),
	url: str(),
	state: oneOf("open", "draft", "merged", "closed"),
	current: bool(),
});
export type PullRequest = Static<typeof PullRequest>;

export const BranchPrs = branchPrsPlugin.remote("prs", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		/** The branch `at`'s folder is on; `null` outside a repository, on a detached head, or without Use there. */
		branch: method(obj({ at: LocationInput }), union([str(), nul()])),
		/** The pull requests of `branch`'s stack, bottom first; none where `branch` has none. */
		stack: method(obj({ at: LocationInput, branch: str({ min: 1, max: 300 }) }), arr(PullRequest)),
	},
});
