// `ReviewRepo` on the server, for a person with Use on the session's machine. Reads run git hardened (`git-run.ts`, as
// Pi's own review does); commit and discard run it as the person's terminal would, hooks, filters and signing included.
import { createHash } from "node:crypto";
import {
	appendedPath,
	type Context,
	type Ctx,
	defineFacet,
	epochNow,
	epochOf,
	type FolderPath,
	invalid,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, type ExecutionEnv, placedFolder, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { placeReachNow } from "@earendil-works/pi-roam/v1/server/files";
import { type Revision, STACK_MAX, type Stack, Vcs } from "@earendil-works/pi-roam/v1/vcs";
import { admitPresent } from "../shared/present.ts";
import { ReviewRepo } from "./contract.ts";
import { Git } from "./git-run.ts";
import { listingOf, WORKING } from "./listing.ts";
import { messages } from "./messages.ts";

export type Repo = { readonly env: ExecutionEnv; readonly root: FolderPath; readonly git: Git };

export default defineFacet((host) => {
	host.serve(
		ReviewRepo,
		({ session }, principal, _admitted, self) => {
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			const caller = callerOfPrincipal(principal);
			const find = async ({ machine, folder }: LocationInput, ctx: Ctx<PiRoamPrincipal>) => {
				if ((await placeReachNow(things, { workspace: session, machine }, caller, ctx)).kind !== "use")
					throw refusal("needs Use", messages.message("noUse"));
				const on = await reachMachine(things, keep.value, session, machine, ctx);
				if (on === undefined) throw refusal("unreachable", messages.message("unreachable"));
				return repoOf(on.env, folder, ctx);
			};
			const must = async (at: LocationInput, ctx: Ctx<PiRoamPrincipal>) => {
				const repo = await find(at, ctx);
				if (repo === undefined) throw refusal("no repository", messages.message("noRepository", at.folder));
				return repo;
			};
			/** The repository, refused when its files aren't as the person saw them or are in conflict. */
			const unchanged = async (at: LocationInput, seen: string, ctx: Ctx<PiRoamPrincipal>) => {
				const repo = await must(at, ctx);
				const now = await statusOf(repo, ctx);
				if (now.seen !== seen) throw refusal("files changed", messages.message("changed"));
				return { repo, now };
			};
			return {
				open: async ({ at, base, scope }, ctx) => {
					const repo = await find(at, ctx);
					if (repo === undefined) return { kind: "none" };
					// The digest is of the files before the rest is read: a change meanwhile is found at the next look, where
					// one missed would keep the old diffs as the new files'.
					const [now, commits] = await Promise.all([statusOf(repo, ctx), stackOf(repo, base, ctx)]);
					const { stack, baseGone } = withWorking(commits, now.dirty);
					const newest = stack.revisions[0]?.revision;
					const oldest = scope === "uncommitted" ? newest : stack.revisions.at(-1)?.revision;
					let listing = null;
					if (newest !== undefined && oldest !== undefined && (scope === "branch" || now.dirty)) {
						const range = { from: oldest, to: newest };
						listing = {
							range,
							listing: await listingOf(repo, await ctx.get(Vcs, { session }), at, range, ctx),
						};
					}
					return { kind: "repository", seen: now.seen, stack, baseGone, listing };
				},
				listing: async ({ at, range }, ctx) =>
					listingOf(await must(at, ctx), await ctx.get(Vcs, { session }), at, range, ctx),
				seen: async ({ at }, ctx) => (await statusOf(await must(at, ctx), ctx)).seen,
				refs: async ({ at }, ctx) => refsOf(await must(at, ctx), ctx),
				commit: async ({ at, message, seen }, ctx) => {
					const { repo, now } = await unchanged(at, seen, ctx);
					// `add -A` would take the files' conflict marks as their resolution.
					if (now.conflicts) throw refusal("conflicts", messages.message("conflicts"));
					await write(repo, ["add", "-A"], ctx);
					await write(repo, ["commit", "-m", message], ctx);
					return null;
				},
				discard: async ({ at, path, previous, seen }, ctx) => {
					const { repo } = await unchanged(at, seen, ctx);
					await discard(repo, previous === undefined ? [path] : [previous, path], ctx);
					return null;
				},
			};
		},
		{ admit: admitPresent },
	);
});

async function repoOf(env: ExecutionEnv, folder: string, context: Context): Promise<Repo | undefined> {
	const out = await new Git(env, folder).quick(["rev-parse", "--show-toplevel"], 64 * 1024, context);
	if (out.exitCode !== 0) return undefined;
	const placed = await placedFolder(env, out.stdout.trim(), context);
	return placed.ok ? { env, root: placed.value, git: new Git(env, placed.value) } : undefined;
}

/** Past this many changed files, the edits of the rest show at the next Refresh or end of a turn. */
const LOOKED_AT_MAX = 200;

/** The work tree now: its digest, whether anything is uncommitted, whether a merge left conflicts. */
async function statusOf({ env, root, git }: Repo, context: Context) {
	const { stdout } = await git.must(
		["status", "--porcelain=v2", "--branch", "--untracked-files=all", "-z"],
		4 * 1024 * 1024,
		context,
	);
	const paths: string[] = [];
	let conflicts = false;
	const records = stdout.split("\0");
	for (let at = 0; at < records.length; at++) {
		const fields = records[at]!.split(" ");
		const before = FIELDS_BEFORE_PATH[fields[0]!];
		if (before === undefined) continue;
		paths.push(fields.slice(before).join(" "));
		if (fields[0] === "u") conflicts = true;
		// A rename's old path is a record of its own.
		if (fields[0] === "2") at++;
	}
	const hash = createHash("sha1").update(stdout);
	// The status names a file edited twice the same way both times: its time and size tell.
	const infos = await Promise.all(
		paths.slice(0, LOOKED_AT_MAX).map((path) => env.fileInfo(appendedPath(root, path)!, context)),
	);
	for (const info of infos) hash.update(info.ok ? `${info.value.mtimeMs} ${info.value.size}\n` : "gone\n");
	return { seen: hash.digest("hex"), dirty: paths.length > 0, conflicts };
}

/** The fields before the path in each kind of `status --porcelain=v2` record. */
const FIELDS_BEFORE_PATH: Readonly<Record<string, number>> = { "1": 8, "2": 9, u: 10, "?": 1 };

const LOG_FORMAT = "--format=%H%x00%h%x00%an%x00%at%x00%s%x1e";

type StackOf = { readonly stack: Stack; readonly baseGone: boolean };

/** The stack as Pi's git backend reads it, without the working copy, but from branch `asked` where given. */
async function stackOf({ root, git }: Repo, asked: string | undefined, context: Context): Promise<StackOf> {
	const [branchOut, head] = await Promise.all([
		git.quick(["symbolic-ref", "--quiet", "--short", "HEAD"], 4096, context),
		git.quick(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], 4096, context),
	]);
	const branch = branchOut.exitCode === 0 ? branchOut.stdout.trim() : "";
	const stack: Stack = { root, backend: "git", branch, base: null, revisions: [], cut: false };
	if (head.exitCode !== 0) return { stack, baseGone: false };
	const picked = asked === undefined ? null : await baseAt(git, asked, context);
	const base = picked ?? (await defaultBase(git, branch, context));
	const span = base === null ? "HEAD" : `${base.revision}..HEAD`;
	const log = await git.must(["log", LOG_FORMAT, "-n", `${STACK_MAX + 1}`, span, "--"], 4 * 1024 * 1024, context);
	const commits = revisionsIn(log.stdout);
	return {
		stack: { ...stack, base, revisions: commits.slice(0, STACK_MAX), cut: commits.length > STACK_MAX },
		baseGone: asked !== undefined && picked === null,
	};
}

function withWorking({ stack, baseGone }: StackOf, dirty: boolean): StackOf {
	if (!dirty) return { stack, baseGone };
	const working: Revision = { revision: WORKING, kind: "working", short: "", title: "", author: "", at: epochNow() };
	return { stack: { ...stack, revisions: [working, ...stack.revisions] }, baseGone };
}

/** Where `HEAD` left branch `name`; `null` where there is no such branch or nothing in common. */
async function baseAt(git: Git, name: string, context: Context): Promise<Stack["base"]> {
	const [local, remote] = await Promise.all(
		["heads", "remotes"].map((kind) => git.quick(["merge-base", "HEAD", `refs/${kind}/${name}`], 4096, context)),
	);
	const merge = local!.exitCode === 0 ? local! : remote!;
	return merge.exitCode === 0 ? { name, revision: merge.stdout.trim() } : null;
}

async function defaultBase(git: Git, branch: string, context: Context): Promise<Stack["base"]> {
	const origin = await git.quick(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], 4096, context);
	const named = origin.exitCode === 0 ? [origin.stdout.trim()] : [];
	for (const name of [...named, "origin/main", "origin/master", "main", "master"]) {
		const base = name === branch ? null : await baseAt(git, name, context);
		if (base !== null) return base;
	}
	return null;
}

function revisionsIn(stdout: string): Revision[] {
	return stdout.split("\x1e").flatMap((record): Revision[] => {
		const [revision, short, author, at, title] = record.replace(/^\n/, "").split("\0");
		if (revision === undefined || title === undefined) return [];
		return [
			{
				revision,
				kind: "commit",
				short: short!.slice(0, 40),
				title: title.slice(0, 500),
				author: author!.slice(0, 200),
				at: epochOf(Number(at) * 1000),
			},
		];
	});
}

async function refsOf({ git }: Repo, context: Context): Promise<string[]> {
	const out = await git.must(
		[
			"for-each-ref",
			"--sort=-committerdate",
			"--format=%(HEAD)%(refname:short)%09%(symref)",
			"refs/heads",
			"refs/remotes",
		],
		1024 * 1024,
		context,
	);
	return out.stdout.split("\n").flatMap((line) => {
		const [ref = "", symref] = line.split("\t");
		// `*` marks the current branch; origin/HEAD names another one listed.
		return ref.length < 2 || ref.startsWith("*") || symref !== "" ? [] : [ref.slice(1, 301)];
	});
}

async function discard(repo: Repo, paths: readonly string[], context: Context): Promise<void> {
	const { git } = repo;
	const head = await git.run(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], 4096, context);
	const tracked: string[] = [];
	for (const path of paths) {
		const inIndex = (await git.must(["ls-files", "-z", "--", path], 64 * 1024, context)).stdout !== "";
		const inHead =
			head.exitCode === 0 &&
			(await git.must(["ls-tree", "-z", "--name-only", "HEAD", "--", path], 64 * 1024, context)).stdout !== "";
		if (inHead || (inIndex && head.exitCode === 0)) tracked.push(path);
		else if (inIndex) await write(repo, ["rm", "-f", "--", path], context);
		else await write(repo, ["clean", "-f", "--", path], context);
	}
	if (tracked.length > 0)
		await write(repo, ["restore", "--source=HEAD", "--staged", "--worktree", "--", ...tracked], context);
}

/** Git with the login shell's PATH, for what hooks and signing run (Homebrew, mise). */
const AS_IN_A_TERMINAL = `path=$("\${SHELL:-/bin/sh}" -lic 'printenv PATH' 2>/dev/null </dev/null | tail -n 1)
[ -n "$path" ] && export PATH="$path"
exec git --literal-pathspecs "$@"`;

/** Hooks may run a while, and signing may ask the person for a passphrase. */
const WRITE_SECONDS = 180;

async function write({ env, root }: Repo, args: readonly string[], context: Context): Promise<void> {
	let output = "";
	const result = await env.exec(
		["/bin/sh", "-c", AS_IN_A_TERMINAL, "git", ...args],
		{
			cwd: root,
			timeout: WRITE_SECONDS,
			env: { GIT_TERMINAL_PROMPT: "0", GIT_EDITOR: "true" },
			onOutput: (text) => {
				output = (output + text).slice(-4000);
			},
		},
		context,
	);
	if (result.ok && result.value.exitCode === 0) return;
	const words = result.ok ? output.trim() || `git ${args[0]} failed` : result.error.message;
	throw refusal(words, messages.message("failed", words));
}

function refusal(text: string, message: ReturnType<typeof messages.message>) {
	return invalid("args", `review: ${text}`, { message });
}
