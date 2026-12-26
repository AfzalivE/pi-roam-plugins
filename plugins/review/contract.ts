// What Pi's own review (`Vcs`, `pi.vcs`) has no method for: a stack from a base the reader picks, whether the files
// changed since, commit and discard. Diffs and comments stay `Vcs`'s, so both panes share them.
import {
	arr,
	bool,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	Server,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { ChangedFiles, FILES_MAX, RepoPath, Stack, VcsRange } from "@earendil-works/pi-roam/v1/vcs";
import { reviewPlugin } from "./plugin.ts";

/** What the work tree, the index and `HEAD` were at a read, as a digest: any change of them changes it. */
const Seen = str({ min: 1, max: 100 });

const Ref = str({ min: 1, max: 300 });

/**
 * The files a range changed, and their patches read at once: `Vcs`'s, but in one git command for all of them. A file
 * without one (a large diff, past the total) is asked of `Vcs`.
 */
const Listing = obj({
	files: ChangedFiles,
	patches: arr(obj({ path: RepoPath, text: str() }), { max: FILES_MAX }),
});
export type Listing = Static<typeof Listing>;

/** What the pane shows: the uncommitted changes, or the branch's. */
const Scope = oneOf("uncommitted", "branch");
export type Scope = Static<typeof Scope>;

/** The repository as it was `seen`; `baseGone`: the base asked for is no branch any more, so it is the default one. */
export const RepoRead = union([
	obj({ kind: lit("none") }),
	obj({
		kind: lit("repository"),
		stack: Stack,
		seen: Seen,
		baseGone: bool(),
		/** All of the scope asked for; `null`: it has no changes. */
		listing: union([obj({ range: VcsRange, listing: Listing }), nul()]),
	}),
]);
export type RepoRead = Static<typeof RepoRead>;

export const ReviewRepo = reviewPlugin.remote("repo", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		/** The repository holding `at`'s folder, its commits since branch `base` (left out: the default branch). */
		open: method(obj({ at: LocationInput, base: opt(Ref), scope: Scope }), RepoRead),
		/** What `range` changed. */
		listing: method(obj({ at: LocationInput, range: VcsRange }), Listing),
		/** What the files are now (`Seen`). */
		seen: method(obj({ at: LocationInput }), Seen),
		/** The branches to compare with, the last committed first, without the current one. */
		refs: method(obj({ at: LocationInput }), arr(Ref)),
		/** Commits every change, untracked files too. Refused when the files aren't as `seen`. */
		commit: method(obj({ at: LocationInput, message: str({ min: 1, max: 20_000 }), seen: Seen })),
		/**
		 * Puts file `path` (before a rename: `previous`) back as `HEAD` has it; one `HEAD` doesn't have is deleted.
		 * Refused when the files aren't as `seen`.
		 */
		discard: method(obj({ at: LocationInput, path: RepoPath, previous: opt(RepoPath), seen: Seen })),
	},
});
