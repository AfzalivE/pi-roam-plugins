// `BranchPrs` on the server: `git` and `gh` run in the session's folder on its machine, for a person with Use there.
import { type Context, type Ctx, defineFacet, invalid, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, type ExecutionEnv, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { placeReachNow } from "@earendil-works/pi-roam/v1/server/files";
import { admitPresent } from "../shared/present.ts";
import { BranchPrs } from "./contract.ts";
import { messages } from "./messages.ts";
import { FIELDS, type Pull, stackOf } from "./stack.ts";

/**
 * Finds `gh` and becomes it: on the PATH, else on the login shell's, which has what the shell's startup files add
 * (mise, asdf, Homebrew).
 */
const GH = `gh=$(command -v gh) || gh=$("\${SHELL:-/bin/sh}" -lic 'command -v gh' 2>/dev/null </dev/null | grep '^/' | tail -n 1)
[ -n "$gh" ] || { echo "Cannot find gh: install the GitHub CLI on this machine." >&2; exit 127; }
exec "$gh" "$@"`;

/** `gh`'s words in a repository with no GitHub remote: it has no pull requests, which is no failure. */
const NO_GITHUB = /no git remotes found|none of the git remotes/i;

export default defineFacet((host) => {
	host.serve(
		BranchPrs,
		({ session }, principal, _admitted, self) => {
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			const caller = callerOfPrincipal(principal);
			/** Whether the caller has Use on `at`'s machine now. */
			const mayUse = async (at: LocationInput, ctx: Ctx<PiRoamPrincipal>) =>
				(await placeReachNow(things, { workspace: session, machine: at.machine }, caller, ctx)).kind === "use";
			const envOf = async (at: LocationInput, ctx: Context) => {
				const on = await reachMachine(things, keep.value, session, at.machine, ctx);
				if (on === undefined)
					throw invalid("args", "branch-prs: unreachable", { message: messages.message("unreachable") });
				return on.env;
			};
			return {
				branch: async ({ at }, ctx) => {
					if (!(await mayUse(at, ctx))) return null;
					const out = await run(await envOf(at, ctx), ["git", "branch", "--show-current"], at.folder, 15, ctx);
					return out.exitCode === 0 ? out.stdout.trim() || null : null;
				},
				stack: async ({ at, branch }, ctx) => {
					if (!(await mayUse(at, ctx)))
						throw invalid("args", "branch-prs: needs Use", { message: messages.message("noUse") });
					const list = ["pr", "list", "--state", "all", "--limit", "300", "--json", FIELDS];
					const out = await run(await envOf(at, ctx), ["/bin/sh", "-c", GH, "gh", ...list], at.folder, 30, ctx);
					if (out.exitCode === 0) return stackOf(JSON.parse(out.stdout) as Pull[], branch);
					if (NO_GITHUB.test(out.stderr)) return [];
					throw failed(out.stderr.trim().split("\n")[0] || "gh pr list failed");
				},
			};
		},
		{ admit: admitPresent },
	);
});

/** Runs `argv` in `cwd` on `env`'s machine for at most `timeout` seconds. */
async function run(env: ExecutionEnv, argv: readonly string[], cwd: string, timeout: number, ctx: Context) {
	let stdout = "";
	let stderr = "";
	const result = await env.exec(
		argv,
		{
			cwd,
			timeout,
			env: { GIT_OPTIONAL_LOCKS: "0", GH_PROMPT_DISABLED: "1", NO_COLOR: "1" },
			onOutput: (text, _ctx, { stream }) => {
				if (stream === "stdout") stdout += text;
				else stderr += text;
			},
		},
		ctx,
	);
	if (!result.ok) throw failed(result.error.message);
	return { exitCode: result.value.exitCode, stdout, stderr };
}

function failed(words: string) {
	return invalid("args", `branch-prs: ${words}`, { message: messages.message("failed", words) });
}
