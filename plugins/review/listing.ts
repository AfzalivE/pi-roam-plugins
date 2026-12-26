// A range's changed files (`Vcs`'s answer) with their patches, read in one `git diff` for all the tracked ones and one
// for each new file, where `Vcs.patch` runs several commands per file. Server only.
import { type Context, type Ctx, invalid, type PiRoamPrincipal, type Reference } from "@earendil-works/pi-roam/v1";
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import type { Vcs, VcsRange } from "@earendil-works/pi-roam/v1/vcs";
import type { Listing } from "./contract.ts";
import type { Git } from "./git-run.ts";
import { messages } from "./messages.ts";
import type { Repo } from "./server.ts";

/** The working copy's revision id, as Pi's git backend names it. */
export const WORKING = "working";

/** The longest patch sent with the list (the pane asks before it draws a longer one), and the most of all of them. */
const PATCH_MAX = 256 * 1024;
const TOTAL_MAX = 1536 * 1024;

/** New files whose patches are read with the list, and how many at once. */
const UNTRACKED_MAX = 40;
const AT_ONCE = 8;

/** The flags of Pi's git backend, so a patch is the same text whichever way it is read. */
const FLAGS = ["--no-color", "--no-ext-diff", "--no-textconv", "-M", "--unified=3"];

export async function listingOf(
	{ git }: Repo,
	vcs: Reference<typeof Vcs>,
	at: LocationInput,
	range: VcsRange,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Listing> {
	const [files, tracked] = await Promise.all([vcs.files({ at, range }, ctx), trackedPatches(git, range, ctx)]);
	const patches = new Map(tracked);
	if (range.to === WORKING) {
		const fresh = files.files
			.filter(({ path, status, binary }) => status === "added" && !binary && !patches.has(path))
			.slice(0, UNTRACKED_MAX);
		let next = 0;
		const reader = async () => {
			for (let file = fresh[next++]; file !== undefined; file = fresh[next++]) {
				const out = await git.run(["diff", "--no-index", ...FLAGS, "--", "/dev/null", file.path], PATCH_MAX, ctx);
				// It exits 1 where the files differ: always.
				if (out.exitCode <= 1 && !out.cut) patches.set(file.path, out.stdout);
			}
		};
		await Promise.all(Array.from({ length: AT_ONCE }, reader));
	}
	const sent: Listing["patches"] = [];
	let total = 0;
	for (const { path } of files.files) {
		const text = patches.get(path);
		if (text === undefined || text.length > PATCH_MAX || total + text.length > TOTAL_MAX) continue;
		total += text.length;
		sent.push({ path, text });
	}
	return { files, patches: sent };
}

async function trackedPatches(git: Git, { from, to }: VcsRange, context: Context): Promise<Map<string, string>> {
	for (const end of [from, to])
		if (end !== WORKING && !/^[0-9a-f]{4,64}$/.test(end))
			throw invalid("args", `review: ${end} is no revision`, { message: messages.message("badRevision") });
	const before = from === WORKING ? "HEAD" : `${from}^`;
	const found = await git.quick(["rev-parse", "--verify", "--quiet", `${before}^{commit}`], 4096, context);
	// Before a root commit, or in a repository without one: the empty tree.
	const start =
		found.exitCode === 0
			? found.stdout.trim()
			: (await git.must(["hash-object", "-t", "tree", "/dev/null"], 4096, context)).stdout.trim();
	const ends = to === WORKING ? [start] : [start, to];
	const out = await git.must(["diff", ...FLAGS, ...ends, "--"], 8 * 1024 * 1024, context);
	return patchesIn(out.stdout, out.cut);
}

/** Each file's patch in `text`, by its path now. One whose path git quotes is left out, and so is a `cut` last one. */
export function patchesIn(text: string, cut: boolean): Map<string, string> {
	const found = new Map<string, string>();
	// A line of code starts with its sign: only a file's head starts so.
	const patches = text.split(/^(?=diff --git )/m).filter((patch) => patch !== "");
	if (cut) patches.pop();
	for (const patch of patches) {
		const path = pathOf(patch);
		if (path !== undefined) found.set(path, patch);
	}
	return found;
}

function pathOf(patch: string): string | undefined {
	const hunk = patch.indexOf("\n@@");
	const head = (hunk === -1 ? patch : patch.slice(0, hunk)).split("\n");
	for (const start of ["rename to ", "copy to ", "+++ b/", "--- a/"]) {
		const line = head.find((each) => each.startsWith(start));
		// Git ends a name with spaces in it with a tab there.
		if (line !== undefined) return line.slice(start.length).replace(/\t$/, "");
	}
	// No text changed (a mode, an empty or a binary file): `a/<path> b/<path>`, the same path twice.
	const names = head[0]!.slice("diff --git ".length);
	const half = (names.length - 1) / 2;
	const [a, b] = [names.slice(0, half), names.slice(half + 1)];
	return a.startsWith("a/") && b.startsWith("b/") && a.slice(2) === b.slice(2) ? a.slice(2) : undefined;
}
