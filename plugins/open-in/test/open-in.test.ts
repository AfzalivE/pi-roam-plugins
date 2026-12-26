// Open in on a real Pi and page: the menu opens the worktree with the listed command, a failing command says why, the
// editor writes the file, and a person without Use on the Mac gets nothing.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import {
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	person,
	refused,
	type TestServer,
} from "@earendil-works/pi-roam/v1/testing";
import { pluginsCopy, sessionIn, type TestSession } from "../../shared/test-session.ts";
import { type App, OpenIn } from "../contract.ts";

let page: OpenedPage;
let plugins: string;
let server: TestServer;
let at: TestSession;
let folder: string;
let opened: string;

const file = () => join(server.home, ".config/pi-app-mods/open-in.json");

async function writeList(apps: readonly App[]) {
	await mkdir(join(server.home, ".config/pi-app-mods"), { recursive: true });
	await writeFile(file(), JSON.stringify({ apps }));
}

beforeEach(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "open-in-test-")));
	opened = join(folder, "opened");
	execFileSync("git", ["init", "-q", folder]);
	await mkdir(join(folder, "sub"));
	plugins = await pluginsCopy();
	page = await openPage(
		{ plugins: [plugins], as: owner, viewport: DESKTOP, ownServer: "writes in its home" },
		context,
	);
	server = page.server;
	at = await sessionIn(server, join(folder, "sub"), context);
	await writeList([
		{ name: "Record", command: `f() { printf %s "$1" > '${opened}'; }; f` },
		{ name: "Broken", command: "echo no such editor >&2; false" },
	]);
});

afterEach(async () => {
	await page?.close(context);
	await rm(dirname(plugins), { recursive: true, force: true });
	await rm(folder, { recursive: true, force: true });
});

const item = (name: string) =>
	`[...document.querySelectorAll('[data-open-in-menu] [role="menuitem"]')].find((e) => e.textContent.includes(${JSON.stringify(name)}))`;

const press = (expression: string) => page.browser.evaluate(`${expression}.click()`);

async function openMenu() {
	await page.open(at.address);
	await page.browser.click("[data-open-in]");
	await page.browser.wait(item("Finder"));
}

describe("the menu", () => {
	it("opens the worktree's root, not the folder below it, with the picked command", async () => {
		await openMenu();
		await page.browser.wait(`document.querySelector('[data-open-in-menu] img') !== null`);
		if (process.env.SHOTS) await page.browser.screenshot(join(process.env.SHOTS, "open-in.png"));
		await press(item("Record"));
		await page.browser.wait(`document.querySelector('[data-open-in-menu]') === null`);
		assert.equal(await readFile(opened, "utf8"), folder);
	});

	it("stays open with the command's words when it fails", async () => {
		await openMenu();
		await press(item("Broken"));
		await page.browser.wait(`document.querySelector('[data-open-in-menu]')?.textContent.includes("no such editor")`);
	});

	it("opens the editor", async () => {
		await openMenu();
		await press(item("Customize"));
		await page.browser.wait(`document.querySelector('[data-open-in-editor]')?.textContent.includes("Record")`);
		if (process.env.SHOTS) await page.browser.screenshot(join(process.env.SHOTS, "open-in-editor.png"));
		await press(
			`[...document.querySelectorAll('[data-open-in-editor] button')].find((e) => e.textContent.includes("Add app"))`,
		);
		await page.browser.type(`[data-open-in-editor] input`, "Calculator");
		await page.browser.wait(`document.querySelector('[data-open-in-suggested] img') !== null`);
		if (process.env.SHOTS) await page.browser.screenshot(join(process.env.SHOTS, "open-in-add.png"));
		await press(`document.querySelector('[data-open-in-suggested] button')`);
		await press(
			`[...document.querySelectorAll('[data-open-in-editor] button')].find((e) => e.textContent.trim() === "Save")`,
		);
		await page.browser.wait(`document.querySelector('[data-open-in-editor]')?.textContent.includes("Add app")`);
		assert.deepEqual(JSON.parse(await readFile(file(), "utf8")).apps.at(-1), {
			name: "Calculator",
			command: "open -a Calculator",
		});
	});
});

describe("the list", () => {
	const as = <T>(who: PiRoamPrincipal, call: (ref: Awaited<ReturnType<typeof refOf>>) => Promise<T>) =>
		server.host.root(async (ctx) => call(await refOf(ctx)), context, { principal: who });
	const refOf = async (ctx: Parameters<Parameters<TestServer["host"]["root"]>[0]>[0]) => {
		const ref = await ctx.get(OpenIn, { session: at.session });
		const where = { machine: at.machine, folder: join(folder, "sub") };
		return {
			apps: () => ref.apps({ at: where }, ctx),
			open: (app: string) => ref.open({ at: where, app }, ctx),
			save: (apps: App[], version: string) => ref.save({ at: where, apps, version }, ctx),
		};
	};

	it("is refused where the file changed since it was read, or doesn't parse", async () => {
		await as(page.as, async (ref) => {
			const listed = await ref.apps();
			assert.ok(listed.kind === "apps");
			await writeList([]);
			await refused(ref.save([], listed.version), "invalid", "changed");
			await writeFile(file(), "{ broken");
			const broken = await ref.apps();
			assert.ok(broken.kind === "apps" && broken.problem !== "");
			await refused(ref.save([], broken.version), "invalid", "failed");
			assert.equal(await readFile(file(), "utf8"), "{ broken");
		});
	});

	it("falls back to the Herdr mod's file", async () => {
		await rm(file());
		await mkdir(join(server.home, ".config/herdr-app"), { recursive: true });
		await writeFile(
			join(server.home, ".config/herdr-app/open-in.json"),
			JSON.stringify({ apps: [{ name: "Fork", command: "fork" }] }),
		);
		const listed = await as(page.as, (ref) => ref.apps());
		assert.deepEqual(listed.kind === "apps" && listed.apps, [{ name: "Fork", command: "fork" }]);
	});

	it("gives a person without Use on the Mac nothing, and runs nothing for them", async () => {
		const viewer = await person(server, { name: "Vic", in: [at.session], role: "viewer" }, context);
		await as(viewer, async (ref) => {
			assert.deepEqual(await ref.apps(), { kind: "none" });
			await refused(ref.open("Record"), "invalid", "notHere");
		});
	});
});
