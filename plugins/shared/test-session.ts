// Tests only: a session on This device working in `folder` with the page's address of it, and the plugins to load.
import { cp, mkdtemp, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Context, type SessionId, sessionOf, until, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/**
 * A copy of this repository's plugins for a test server, the caller's to remove. Loaded from the repository itself, Pi
 * Roam 1.12's build refuses its own contract files: they lie in this repository's `node_modules`.
 */
export async function pluginsCopy(): Promise<string> {
	const copy = join(await realpath(await mkdtemp(join(tmpdir(), "pi-app-mods-"))), "pi-app-mods");
	await cp(join(ROOT, "plugins"), join(copy, "plugins"), { recursive: true });
	await cp(join(ROOT, "package.json"), join(copy, "package.json"));
	return copy;
}

export type TestSession = {
	readonly session: SessionId;
	readonly machine: MachineId;
	readonly pi: WorkspaceId;
	readonly address: string;
};

export function sessionIn(server: TestServer, folder: string, context: Context): Promise<TestSession> {
	return server.host.root(async (ctx) => {
		const one = await ctx.get(OneThing, { kind: ThisDevice.name });
		const machine = (await until(one.thing, (thing) => thing !== "", within("This device", ctx))) as MachineId;
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const { workspace } = await makeWorkspace(
			things,
			SessionWorkspace,
			{
				workspace: pi,
				name: "Work",
				input: { location: { kind: "folder", location: { machine, folder: ids.folder(folder) } } },
				by: { kind: "plugin", plugin: ids.plugin("afzal.test") },
			},
			ctx,
		);
		return { session: sessionOf(workspace), machine, pi, address: `/w/${pi}/${workspace}?app=pi.coding.app` };
	}, context);
}
