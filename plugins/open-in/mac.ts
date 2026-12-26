// The Mac's side: the login shell's PATH, opening a folder with a command, the installed apps.
import { execFile, spawn } from "node:child_process";
import { mkdtemp, open, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export const run = promisify(execFile);

/** How long a command is watched for a failure before it is left running. */
const WATCHED_MS = 1000;

/** The PATH of the login shell: the server's can miss what the shell's startup files add (mise, asdf, ~/.bin). */
export async function shellPath(): Promise<string> {
	const child = run(userInfo().shell || "/bin/zsh", ["-lic", 'printf "\\n__PATH__%s" "$PATH"'], { timeout: 15_000 });
	child.child.stdin?.end();
	const path = (await child).stdout.split("__PATH__").at(-1)?.trim();
	if (!path) throw new Error("Cannot read PATH from the login shell");
	return path;
}

/** The worktree that holds `folder`, else `folder` itself. */
export async function worktreeOf(folder: string): Promise<string> {
	const out = await run("git", ["rev-parse", "--show-toplevel"], { cwd: folder }).catch(() => undefined);
	return out?.stdout.trim() || folder;
}

/**
 * Runs `command` with `folder` as one more argument. It may stay in the foreground: it is left running, and only an exit
 * within a second is reported, with what it wrote to stderr.
 */
export async function openWith(command: string, folder: string, path: string): Promise<void> {
	const scratch = await mkdtemp(join(tmpdir(), "open-in-"));
	// A file, not a pipe: the command may write to it after this returned.
	const errors = await open(join(scratch, "stderr"), "w");
	try {
		const child = spawn("/bin/sh", ["-c", `${command} "$1"`, "open-in", folder], {
			cwd: folder,
			detached: true,
			env: { ...process.env, PATH: path },
			stdio: ["ignore", "ignore", errors.fd],
		});
		const code = await new Promise<number | null>((resolve, reject) => {
			const timer = setTimeout(() => resolve(0), WATCHED_MS);
			child.once("error", (error) => {
				clearTimeout(timer);
				reject(error);
			});
			child.once("exit", (exit) => {
				clearTimeout(timer);
				resolve(exit);
			});
		});
		child.unref();
		if (code !== 0) {
			const words = (await readFile(join(scratch, "stderr"), "utf8")).trim();
			throw new Error(words || `${command} exited with ${code}`);
		}
	} finally {
		await errors.close();
		await rm(scratch, { recursive: true, force: true });
	}
}

/** The apps in the usual folders and the folders in them: each one's path by its name, sorted, the first of a name. */
export async function installedApps(home: string): Promise<ReadonlyMap<string, string>> {
	const roots = ["/Applications", join(home, "Applications"), "/System/Applications"];
	const paths = await Promise.all(
		roots.map(async (root) => {
			const here = await foldersIn(root);
			const inner = here.filter((path) => !path.endsWith(".app")).map(foldersIn);
			return [...here, ...(await Promise.all(inner)).flat()].filter((path) => path.endsWith(".app"));
		}),
	);
	const byName = new Map<string, string>();
	for (const path of paths.flat()) {
		const name = path.slice(path.lastIndexOf("/") + 1, -".app".length);
		if (!byName.has(name)) byName.set(name, path);
	}
	return new Map([...byName].sort(([a], [b]) => a.localeCompare(b)));
}

async function foldersIn(folder: string): Promise<string[]> {
	const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
	return entries
		.filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
		.map(({ name }) => join(folder, name));
}
