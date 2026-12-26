// `OpenIn` on the server: only for a session working on This device (apps open on the Mac the server runs on), and only
// for a person with Use there, who could run the same commands in a terminal.
import { join } from "node:path";
import {
	type Ctx,
	callerKeyOf,
	defineFacet,
	invalid,
	type MessageData,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { placeReachNow } from "@earendil-works/pi-roam/v1/server/files";
import { admitPresent } from "../shared/present.ts";
import { readApps, writeApps } from "./app-file.ts";
import { FINDER, OpenIn } from "./contract.ts";
import { iconsOf } from "./icons.ts";
import { installedApps, openWith, shellPath, worktreeOf } from "./mac.ts";
import { messages } from "./messages.ts";

export default defineFacet((host) => {
	host.serve(
		OpenIn,
		({ session }, principal, _admitted, self) => {
			const things = self.get(Things, {});
			const runtime = self.registry(ServerRuntime);
			const caller = callerOfPrincipal(principal);
			let path: Promise<string> | undefined;
			/** The login shell's PATH, read once per object; a failed read is tried again. */
			const thePath = () => {
				path ??= shellPath().catch((error) => {
					path = undefined;
					throw error;
				});
				return path;
			};
			const opensHere = async ({ machine }: LocationInput, ctx: Ctx<PiRoamPrincipal>) => {
				if (process.platform !== "darwin") return false;
				const reach = await placeReachNow(things, { workspace: session, machine }, caller, ctx);
				if (reach.kind !== "use") return false;
				const callerKey = callerKeyOf({ kind: "server" });
				const answer = await things.answerOf({ workspace: session, thing: machine, callerKey }, ctx);
				return answer?.kind === ThisDevice.name;
			};
			const must = async (at: LocationInput, ctx: Ctx<PiRoamPrincipal>) => {
				if (!(await opensHere(at, ctx))) throw refusal("not here", messages.message("notHere"));
			};
			return {
				apps: async ({ at }, ctx) => {
					if (!(await opensHere(at, ctx))) return { kind: "none" };
					return { kind: "apps", ...(await readApps(runtime.value.home)) };
				},
				open: async ({ at, app: name }, ctx) => {
					await must(at, ctx);
					const { apps } = await readApps(runtime.value.home);
					const app = [...apps, FINDER].find((each) => each.name === name);
					if (app === undefined) throw refusal(`no app ${name}`, messages.message("noApp", name));
					try {
						await openWith(app.command, await worktreeOf(at.folder), await thePath());
					} catch (error) {
						const words = error instanceof Error ? error.message : String(error);
						throw refusal(words, messages.message("failed", words));
					}
					return null;
				},
				save: async ({ at, apps, version }, ctx) => {
					await must(at, ctx);
					const names = [...apps, FINDER].map((app) => app.name);
					const twice = names.find((name, index) => names.indexOf(name) !== index);
					if (twice !== undefined) throw refusal(`two apps ${twice}`, messages.message("duplicate", twice));
					const now = await readApps(runtime.value.home);
					// A file that doesn't parse is the person's to fix, never overwritten.
					if (now.problem !== "") throw refusal(now.problem, messages.message("failed", now.problem));
					if (now.version !== version) throw refusal("the file changed", messages.message("changed"));
					await writeApps(runtime.value.home, apps);
					return null;
				},
				icons: async ({ at, apps }, ctx) => {
					await must(at, ctx);
					const { home, cacheDir } = runtime.value;
					return iconsOf(apps, { home, path: await thePath(), dir: join(cacheDir, "afzal.open-in") });
				},
				installed: async ({ at }, ctx) => {
					await must(at, ctx);
					return [...(await installedApps(runtime.value.home)).keys()];
				},
			};
		},
		{ admit: admitPresent },
	);
});

function refusal(text: string, message: MessageData) {
	return invalid("args", `open-in: ${text}`, { message });
}
