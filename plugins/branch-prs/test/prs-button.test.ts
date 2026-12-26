// The PRs button on a real Pi and page, with a `gh` of the test's own: it counts and lists the branch's stack, follows a
// checkout, and hides where the branch has no pull request.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmod, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { DESKTOP, type OpenedPage, openPage, owner, person } from "@earendil-works/pi-roam/v1/testing";
import { pluginsCopy, sessionIn, type TestSession } from "../../shared/test-session.ts";
import { BranchPrs } from "../contract.ts";

const PATH = process.env.PATH;

let page: OpenedPage;
let plugins: string;
let at: TestSession;
let folder: string;
let bin: string;

const git = (...args: string[]) => execFileSync("git", ["-C", folder, ...args]);
const pull = (number: number, title: string, headRefName: string, baseRefName: string, state = "OPEN") => ({
	number,
	title,
	state,
	isDraft: false,
	headRefName,
	baseRefName,
	url: `https://github.com/o/r/pull/${number}`,
});

beforeEach(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "branch-prs-")));
	bin = await mkdtemp(join(tmpdir(), "branch-prs-bin-"));
	const pulls = [pull(12, "Show the list", "list", "model"), pull(11, "Add the model", "model", "main", "MERGED")];
	await writeFile(join(bin, "gh"), `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(pulls)}\nJSON\n`);
	await chmod(join(bin, "gh"), 0o755);
	process.env.PATH = `${bin}:${PATH}`;
	execFileSync("git", ["init", "-q", "-b", "list", folder]);
	plugins = await pluginsCopy();
	page = await openPage({ plugins: [plugins], as: owner, viewport: DESKTOP, ownServer: "a PATH of its own" }, context);
	at = await sessionIn(page.server, folder, context);
});

afterEach(async () => {
	process.env.PATH = PATH;
	await page?.close(context);
	await rm(dirname(plugins), { recursive: true, force: true });
	await rm(folder, { recursive: true, force: true });
	await rm(bin, { recursive: true, force: true });
});

it("lists the branch's stack bottom first, and hides on a branch without one", async () => {
	await page.open(at.address);
	await page.browser.wait(`document.querySelector('[data-branch-prs]')?.textContent.includes("PRs 2")`);
	await page.browser.click("[data-branch-prs]");
	await page.browser.wait(`document.querySelectorAll('[data-branch-prs-list] a').length === 2`);
	if (process.env.SHOTS) await page.browser.screenshot(join(process.env.SHOTS, "branch-prs.png"));
	const rows = await page.browser.evaluate<{ href: string; current: string | null }[]>(
		`[...document.querySelectorAll('[data-branch-prs-list] a')].map((a) => ({ href: a.href, current: a.getAttribute("aria-current") }))`,
	);
	assert.deepEqual(rows, [
		{ href: "https://github.com/o/r/pull/11", current: null },
		{ href: "https://github.com/o/r/pull/12", current: "true" },
	]);
	git("symbolic-ref", "HEAD", "refs/heads/main");
	await page.browser.wait(`document.querySelector('[data-branch-prs]') === null`);
});

it("reads no branch for a person without Use on the machine", async () => {
	const viewer = await person(page.server, { name: "Vic", in: [at.session], role: "viewer" }, context);
	const branch = await page.server.host.root(
		async (ctx) =>
			(await ctx.get(BranchPrs, { session: at.session })).branch({ at: { machine: at.machine, folder } }, ctx),
		context,
		{ principal: viewer },
	);
	assert.equal(branch, null);
});
