// What a project does on its machine, as the server: its own folder, a thread's worktrees, its files, and `gh`'s view of
// a branch. Who may ask is decided before (`hub.ts`).
import { type Context, invalid, type Reference } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ExecutionEnv, Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import type { FileRow, ProjectSettings, Pull } from "./contract.ts";
import { slugOf } from "./look.ts";
import { messages } from "./messages.ts";

/** The registry's value: how the server reaches machines. */
export type Keep = { readonly value: Parameters<typeof reachMachine>[1] };
export type { MachineConnections };

export type Ran = { readonly code: number; readonly out: string; readonly err: string };

/** A project's machine for one use: its commands and files. */
export class Host {
	readonly env: ExecutionEnv;
	readonly home: string;
	constructor(env: ExecutionEnv, home: string) {
		this.env = env;
		this.home = home;
	}

	/** Runs `argv` in `cwd` for at most `seconds`; a command that couldn't start throws. */
	async run(argv: readonly string[], cwd: string, seconds: number, ctx: Context): Promise<Ran> {
		let out = "";
		let err = "";
		const result = await this.env.exec(
			argv,
			{
				cwd,
				timeout: seconds,
				env: { GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", NO_COLOR: "1" },
				onOutput: (text, _ctx, { stream }) => {
					if (stream === "stdout") out += text;
					else err += text;
				},
			},
			ctx,
		);
		if (!result.ok) throw failed(result.error.message);
		return { code: result.value.exitCode, out, err };
	}

	async git(folder: string, args: readonly string[], ctx: Context, seconds = 30): Promise<Ran> {
		return this.run(["git", ...args], folder, seconds, ctx);
	}
}

export function failed(words: string) {
	return invalid("args", `projects: ${words}`, { message: messages.message("failed", words) });
}

/** The machine of `settings`' project. */
export async function hostOf(
	settings: Pick<ProjectSettings, "workspace" | "machine">,
	things: Reference<typeof Things>,
	keep: Keep,
	ctx: Context,
): Promise<Host> {
	const on = await reachMachine(things, keep.value, settings.workspace, settings.machine as MachineId, ctx);
	if (on === undefined) throw invalid("args", "projects: no machine", { message: messages.message("noMachine") });
	return new Host(on.env, on.home);
}

/** Makes the project's own folder on its machine and answers it. */
export async function makeHome(host: Host, name: string, workspace: string, ctx: Context): Promise<string> {
	// The end of the id: ids made close together start alike.
	const home = `${host.home}/.pi-projects/${slugOf(name)}-${workspace.slice(-8)}`;
	for (const folder of ["files", "threads"])
		must(await host.env.createDir(`${home}/${folder}`, { recursive: true }, ctx));
	return home;
}

function must<T>(result: { ok: true; value: T } | { ok: false; error: Error }): T {
	if (!result.ok) throw failed(result.error.message);
	return result.value;
}

/** `folder` as the machine names it, or a refusal where there is none. */
export async function realFolder(host: Host, folder: string, ctx: Context): Promise<string> {
	const typed = folder.trim().replace(/^~(?=\/|$)/, host.home);
	const path = await host.env.canonicalPath(typed, ctx);
	const info = path.ok ? await host.env.fileInfo(path.value, ctx) : undefined;
	if (!path.ok || !typed.startsWith("/") || !info?.ok || info.value.kind !== "directory")
		throw invalid("args", "projects: no folder", { message: messages.message("noFolder") });
	return path.value;
}

/** Where a thread works. */
export type Workplace = {
	readonly folder: string;
	readonly branch: string;
	/** What to tell its agent of its folders. */
	readonly notes: string;
};

/**
 * Makes a new thread's workplace: a worktree of each repository on a new branch from its default branch (a folder that
 * is no repository is worked in where it is), then the project's setup script.
 */
export async function makeWorkplace(
	host: Host,
	settings: ProjectSettings,
	title: string,
	key: string,
	ctx: Context,
): Promise<Workplace> {
	const name = `${slugOf(title)}-${key}`;
	const root = `${settings.home}/threads/${name}`;
	must(await host.env.createDir(root, { recursive: true }, ctx));
	const branch = `project/${name}`;
	const notes: string[] = [];
	const trees: string[] = [];
	for (const folder of settings.folders) {
		const top = await host.git(folder, ["rev-parse", "--show-toplevel"], ctx);
		if (top.code !== 0) {
			notes.push(`- \`${folder}\` is no git repository: work in it where it is, with care, as others may too.`);
			continue;
		}
		const base = await baseOf(host, folder, ctx);
		const tree = uniqueIn(trees, `${root}/${folder.split("/").at(-1) || "repo"}`);
		const added = await host.git(folder, ["worktree", "add", "-b", branch, tree, base], ctx, 120);
		if (added.code !== 0) throw failed(`git worktree add: ${lastLine(added.err)}`);
		trees.push(tree);
		notes.push(
			`- \`${tree}\`: your own worktree of \`${folder}\`, on the new branch \`${branch}\` from \`${base}\`.`,
		);
	}
	const folder = trees.length === 1 ? trees[0]! : root;
	if (settings.setup.trim() !== "") {
		const ran = await host.run(["/bin/sh", "-c", settings.setup], folder, 600, ctx);
		notes.push(
			ran.code === 0
				? "- The project's setup script ran here."
				: `- The project's setup script failed (exit ${ran.code}): ${(ran.err || ran.out).trim().slice(-1500)}`,
		);
	}
	return { folder, branch: trees.length === 0 ? "" : branch, notes: notes.join("\n") };
}

function uniqueIn(taken: readonly string[], path: string): string {
	let free = path;
	for (let n = 2; taken.includes(free); n++) free = `${path}-${n}`;
	return free;
}

/** What a thread's branch starts from: the remote's default branch as fetched now, else what the folder is on. */
async function baseOf(host: Host, folder: string, ctx: Context): Promise<string> {
	const head = await host.git(folder, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], ctx);
	const remote = head.code === 0 ? head.out.trim() : "";
	if (remote === "") return "HEAD";
	// Offline, the last fetched state is what there is.
	await host.git(folder, ["fetch", "--quiet", "origin", remote.replace(/^origin\//, "")], ctx, 60).catch(() => {});
	return remote;
}

/** Removes a thread's worktrees; their branches stay, and so does a worktree with work not committed. */
export async function dropWorkplace(host: Host, settings: ProjectSettings, folder: string, ctx: Context) {
	const root = threadRoot(settings, folder);
	if (root === undefined) return;
	for (const repo of settings.folders) {
		const list = await host.git(repo, ["worktree", "list", "--porcelain"], ctx).catch(() => undefined);
		for (const line of list?.out.split("\n") ?? []) {
			const tree = line.startsWith("worktree ") ? line.slice("worktree ".length) : "";
			if (tree.startsWith(`${root}/`)) await host.git(repo, ["worktree", "remove", tree], ctx, 60).catch(() => {});
		}
	}
	// Only when nothing is left in it.
	await host.run(["rmdir", root], settings.home, 10, ctx).catch(() => {});
}

function threadRoot(settings: ProjectSettings, folder: string): string | undefined {
	const threads = `${settings.home}/threads/`;
	if (settings.home === "" || !folder.startsWith(threads)) return undefined;
	const name = folder.slice(threads.length).split("/")[0]!;
	return name === "" || name === ".." ? undefined : `${threads}${name}`;
}

const lastLine = (text: string) => text.trim().split("\n").at(-1) ?? "";

/** `path` inside the project's files, as a full path; refused outside them. */
export function insideFiles(settings: ProjectSettings, path: string): string {
	const parts = path.split("/").filter((part) => part !== "" && part !== ".");
	if (settings.home === "" || parts.length === 0 || parts.includes("..") || path.includes("\0"))
		throw invalid("args", "projects: bad path", { message: messages.message("badPath") });
	return `${settings.home}/files/${parts.join("/")}`;
}

/** `path` with every link on the way followed, refused where that leaves the project's files. */
export async function existingInside(
	host: Host,
	settings: ProjectSettings,
	path: string,
	ctx: Context,
): Promise<string> {
	const full = insideFiles(settings, path);
	const root = must(await host.env.canonicalPath(`${settings.home}/files`, ctx));
	const real = must(await host.env.canonicalPath(full, ctx));
	if (!real.startsWith(`${root}/`))
		throw invalid("args", "projects: bad path", { message: messages.message("badPath") });
	return real;
}

const LISTED_MAX = 2_000;

/** Every file and folder of the project's files, hidden ones and `node_modules` left out. */
export async function listFiles(host: Host, settings: ProjectSettings, ctx: Context): Promise<FileRow[]> {
	if (settings.home === "") return [];
	const root = `${settings.home}/files`;
	const rows: FileRow[] = [];
	const waiting = [""];
	for (let at = waiting.shift(); at !== undefined && rows.length < LISTED_MAX; at = waiting.shift()) {
		const listed = await host.env.listDir(at === "" ? root : `${root}/${at}`, ctx);
		if (!listed.ok) {
			if (at === "" && listed.error.code !== "not_found") throw failed(listed.error.message);
			continue;
		}
		for (const { name, kind, size, mtimeMs } of listed.value) {
			if (name.startsWith(".") || name === "node_modules" || kind === "symlink") continue;
			const path = at === "" ? name : `${at}/${name}`;
			rows.push({ path, folder: kind === "directory", size, at: Math.round(mtimeMs) as FileRow["at"] });
			if (kind === "directory") waiting.push(path);
		}
	}
	return rows;
}

/** Finds `gh` (also where only the login shell has it) and becomes it. */
const GH = `gh=$(command -v gh) || gh=$("\${SHELL:-/bin/sh}" -lic 'command -v gh' 2>/dev/null </dev/null | grep '^/' | tail -n 1)
[ -n "$gh" ] || exit 127
exec "$gh" "$@"`;

const PULL_FIELDS =
	"number,title,url,state,isDraft,reviewDecision,autoMergeRequest,mergeStateStatus,statusCheckRollup,headRefOid,comments,reviews";

/** What `gh` says of a branch's pull request, and what tells one look from the next. */
export type PullLook = { readonly pull: Pull; readonly head: string; readonly comments: string; readonly said: string };

/** The newest pull request of the branch `folder` is on; `null`: none, or `gh` can't say. */
export async function lookAtPull(host: Host, folder: string, ctx: Context): Promise<PullLook | null> {
	const branch = (await host.git(folder, ["branch", "--show-current"], ctx)).out.trim();
	if (branch === "") return null;
	const args = ["pr", "list", "--head", branch, "--state", "all", "--limit", "1", "--json", PULL_FIELDS];
	const ran = await host.run(["/bin/sh", "-c", GH, "gh", ...args], folder, 30, ctx);
	if (ran.code !== 0) return null;
	const [found] = JSON.parse(ran.out) as GhPull[];
	return found === undefined ? null : pullOf(found);
}

type GhPull = {
	readonly number: number;
	readonly title: string;
	readonly url: string;
	readonly state: string;
	readonly isDraft: boolean;
	readonly reviewDecision: string;
	readonly autoMergeRequest: unknown;
	readonly mergeStateStatus: string;
	readonly headRefOid: string;
	readonly statusCheckRollup: readonly {
		readonly status?: string;
		readonly conclusion?: string;
		readonly state?: string;
	}[];
	readonly comments: readonly GhSaid[];
	readonly reviews: readonly (GhSaid & { readonly state: string })[];
};
type GhSaid = {
	readonly id: string;
	readonly body: string;
	readonly author: { readonly login: string } | null;
	readonly authorAssociation: string;
};

/** Whose words reach a thread: it has a shell, and on a public repository anyone may comment. */
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];

const BAD = ["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"];

/** `gh`'s pull request as the thread's row and its watcher use it. */
export function pullOf(gh: GhPull): PullLook {
	const checks = gh.statusCheckRollup.map(({ conclusion, state, status }) => conclusion || state || status || "");
	const last = [...gh.comments, ...gh.reviews].filter(
		({ body, authorAssociation }) => body.trim() !== "" && TRUSTED.includes(authorAssociation),
	);
	return {
		pull: {
			number: gh.number,
			title: gh.title,
			url: gh.url,
			state: gh.state === "MERGED" ? "merged" : gh.state === "CLOSED" ? "closed" : "open",
			draft: gh.isDraft,
			approved: gh.reviewDecision === "APPROVED",
			merging: gh.autoMergeRequest !== null || gh.mergeStateStatus === "QUEUED",
			checks:
				checks.length === 0
					? "none"
					: checks.some((check) => BAD.includes(check))
						? "failed"
						: checks.every((check) => ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(check))
							? "passed"
							: "pending",
		},
		head: gh.headRefOid,
		comments: last
			.map(({ id }) => id)
			.sort()
			.join(","),
		said: last
			.slice(-5)
			.map(({ author, body }) => `${author?.login ?? "someone"}: ${body.trim().slice(0, 1000)}`)
			.join("\n\n"),
	};
}
