// The apps' file, `~/.config/pi-app-mods/open-in.json`; until it exists, the Herdr mod's file is read in its place.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { App } from "./contract.ts";

/** The list as read: its apps, the file's content by its hash, and why it can't be read (`""`: it can). */
export type AppFile = { readonly apps: App[]; readonly version: string; readonly problem: string };

const ownPath = (home: string) => join(home, ".config/pi-app-mods/open-in.json");
const herdrPath = (home: string) => join(home, ".config/herdr-app/open-in.json");

export async function readApps(home: string): Promise<AppFile> {
	const own = await textOf(ownPath(home));
	const text = own ?? (await textOf(herdrPath(home)));
	const version = createHash("sha256")
		.update(text ?? "")
		.digest("hex");
	if (text === undefined) return { apps: [], version, problem: "" };
	try {
		return { apps: parse(text), version, problem: "" };
	} catch (error) {
		return { apps: [], version, problem: `open-in.json: ${error instanceof Error ? error.message : error}` };
	}
}

/** Writes the list whole: a reader sees the old file or the new one. */
export async function writeApps(home: string, apps: readonly App[]): Promise<void> {
	const path = ownPath(home);
	await mkdir(dirname(path), { recursive: true });
	const next = `${path}.${process.pid}.tmp`;
	await writeFile(next, `${JSON.stringify({ apps }, null, 2)}\n`);
	await rename(next, path);
}

async function textOf(path: string): Promise<string | undefined> {
	try {
		return await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
		throw error;
	}
}

/** The entries with a name and a command; a hand-edited file's others are left out. */
function parse(text: string): App[] {
	const apps: unknown = JSON.parse(text)?.apps;
	if (!Array.isArray(apps)) return [];
	return apps
		.filter((app) => app?.name && app?.command)
		.map(({ name, command, icon }) => ({
			name: String(name),
			command: String(command),
			...(icon ? { icon: String(icon) } : {}),
		}));
}
