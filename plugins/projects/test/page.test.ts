// The Projects app on a real Pi and page, its sessions on scripted models: a person makes a project, sends work, answers
// a thread's question from the main conversation, starts a suggested thread, and pauses. `SHOTS=<folder>` keeps
// screenshots.
import assert from "node:assert/strict";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	callAnswer,
	callsAnswer,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import { pluginsCopy } from "../../shared/test-session.ts";
import { type Lab, lab } from "./kit.ts";

let page: OpenedPage;
let plugins: string;
let at: Lab | undefined;

beforeEach(async () => {
	plugins = await pluginsCopy();
	page = await openPage({ plugins: [plugins, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
});
afterEach(async () => {
	await at?.close();
	at = undefined;
	await page?.close(context);
	await rm(dirname(plugins), { recursive: true, force: true });
});

const has = (selector: string) => page.browser.wait(`document.querySelector(${JSON.stringify(selector)}) !== null`);
const shows = (text: string) => page.browser.wait(`document.body.innerText.includes(${JSON.stringify(text)})`);
const shot = async (name: string) => {
	if (process.env.SHOTS === undefined) return;
	await mkdir(process.env.SHOTS, { recursive: true });
	await page.browser.screenshot(join(process.env.SHOTS, `projects-${name}.png`));
};

it("shows a project's threads as they work, ask and finish", async () => {
	at = await lab(page.server, page.as, {
		coordinator: [
			callsAnswer([
				{ tool: "start_thread", args: { title: "Profile the API", task: "Find the slow calls." } },
				{
					tool: "suggest_threads",
					args: {
						threads: [
							{ title: "Cache the orders call", summary: "Keep its answer for a minute.", task: "Cache it." },
							{ title: "Add an index", summary: "Orders by customer.", task: "Add it." },
						],
					},
				},
			]),
			"I started a thread to profile the API.",
			"Noted.",
		],
		thread: [
			callAnswer("update_progress", {
				status: "Which load to test with?",
				steps: [
					{ title: "Read the code", done: true },
					{ title: "Measure", done: false },
				],
			}),
			callAnswer("ask_user", {
				question: "Which load should I test with?",
				options: [
					{ label: "Production traffic", detail: "Replays an hour of it.", recommended: true },
					{ label: "A synthetic burst" },
				],
			}),
			"I asked which load to use.",
			"Two calls are slow.",
		],
	});
	await page.open(at.address);
	await has("[data-projects-starters]");
	await has("[data-composer]");
	await shot("new");
	await at.say(at.coordinator, "Why is the API slow?");
	await has("[data-projects-waiting] [data-projects-question]");
	await has('[data-projects-group="waiting"] [data-projects-thread]');
	await shot("waiting");

	// Answered from the main conversation, the thread goes on and its news come back.
	await page.browser.click("[data-projects-waiting] [data-projects-question] button");
	await has('[data-projects-news="done"]');
	await page.browser.wait("document.querySelector('[data-projects-waiting]') === null");
	await has('[data-projects-group="idle"] [data-projects-thread]');
	await shot("done");

	// The thread in the pane, from its chip.
	await page.browser.click('[data-projects-news="done"] [data-projects-chip]');
	await has("[data-projects-open]");
	await shows("Two calls are slow.");
	await shot("thread");
});

it("keeps files, schedules, settings and a pause", async () => {
	at = await lab(page.server, page.as, { coordinator: ["Hello."], thread: ["Listed."] });
	const data = new TextEncoder().encode("# Report\n\nTwo calls are **slow**.\n");
	await at.act((hub, ctx) => hub.putFile({ path: "reports/latency.md", data }, ctx));
	await at.act((hub, ctx) => hub.putFile({ path: "notes.md", data }, ctx));
	await at.act((hub, ctx) => hub.writeMemory({ name: "MEMORY.md", text: "- The orders call is slow\n" }, ctx));
	await at.act((hub, ctx) =>
		hub.addSchedule({ name: "Weekly report", task: "Write it.", cron: "0 9 * * 1", zone: "Europe/Lisbon" }, ctx),
	);
	await page.open(`${at.address}/-/~context`);
	await has('[data-projects-file="notes.md"]');
	await shot("context");
	await page.browser.click('[data-projects-file="notes.md"] button');
	await has("[data-projects-viewer] h1");
	await shot("viewer");
	await page.open(`${at.address}/-/~scheduled`);
	await shows("Every Monday at 9:00 AM");
	await shot("scheduled");
	await page.open(`${at.address}/-/~view`);
	await shows("Nothing here yet");
	for (const section of ["general", "notifications", "memory", "environment", "usage", "advanced"]) {
		await page.open(`${at.address}/-/~settings/${section}`);
		await has(`[data-projects-settings="${section}"]`);
		await shot(`settings-${section}`);
	}
	await at.act((hub, ctx) => hub.pause({ paused: true }, ctx));
	await page.open(at.address);
	await shows("This project is paused.");
	await page.browser.wait("document.querySelector('[data-composer]') === null");
	await shot("paused");
	await page.open("/?app=afzal.projects.app");
	await has(`[data-projects-card="${at.project}"]`);
	await shot("browse");
	await page.browser.click("[data-projects-make]");
	await has("[data-projects-new]");
	await shot("dialog");
});

it("makes a project from the dialog, starts a suggested thread and resolves it", async () => {
	// Its models: the dialog offers the first one of Pi's.
	at = await lab(
		page.server,
		page.as,
		{
			coordinator: [
				callAnswer("suggest_threads", {
					threads: [{ title: "Write the guide", summary: "A page on naming notes.", task: "Write it." }],
				}),
				"Pick one.",
				"Noted.",
			],
			thread: ["Written."],
		},
		{ repo: false },
	);
	await page.open("/?app=afzal.projects.app");
	await page.browser.click("[data-projects-make]");
	await has('[data-projects-new] fieldset[data-providers-picker="pick"]');
	await page.browser.wait(
		"/Faux/i.test(document.querySelector('[data-projects-new] fieldset[data-providers-picker]').innerText)",
	);
	await page.browser.type("#afzal-projects-name", "Notes lab");
	await page.browser.wait("!document.querySelector('[data-projects-new] button[type=submit]').disabled");
	await shot("dialog-filled");
	await page.browser.click('[data-projects-new] [aria-label="Add context"]');
	await page.browser.click('[role="menu"] [role="menuitem"]');
	await has("[data-files-use]");
	await shot("dialog-folders");
	await page.browser.escape();
	await page.browser.wait("document.querySelector('[data-files-use]') === null");
	await page.browser.click("[data-projects-new] button[type=submit]");
	await has("[data-projects-starters]");
	await shows("Ready to get started on Notes lab.");

	await page.open(at.address);
	await at.say(at.coordinator, "What next?");
	await page.browser.click("[data-projects-suggest] button");
	await has('[data-projects-group="idle"] [data-projects-thread]');
	await has("[data-projects-suggest] [data-started]");
	await shot("suggested");
	const [thread] = await at.threads((rows) => rows.length === 1);
	await at.act((hub, ctx) => hub.mark({ sessions: [thread!.session], resolved: true }, ctx));
	await has('[data-projects-group="resolved"]');
});

it("shows one side at a time on a phone", async () => {
	await page.close(context);
	page = await openPage({ plugins: [plugins, TEST_MODEL_PROVIDER], as: owner, viewport: PHONE }, context);
	at = await lab(page.server, page.as, { coordinator: ["Noted."], thread: ["Listed."] }, { repo: false });
	await at.act((hub, ctx) => hub.start({ title: "List the files", task: "List them." }, ctx));
	await page.open(at.address);
	await has("[data-composer]");
	await page.browser.wait("document.documentElement.scrollWidth <= window.innerWidth");
	await shot("phone-chat");
	await page.browser.click("[data-projects-toggle]");
	await has("[data-projects-thread]");
	await shot("phone-threads");
	assert.equal(await page.browser.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true);
	await page.open(at.address);
	await page.browser.click("[data-projects-back]");
	await has("[data-projects-browse]");
});

it("says when the models can't be shown, tries again, and makes the project without them", async () => {
	// Pi's own providers plugin, its list of models failing while the test says so.
	const flag = globalThis as { modelsFail?: boolean };
	const providers = join(dirname(plugins), "providers");
	const builtIn = fileURLToPath(
		new URL("../../../node_modules/@earendil-works/pi-roam/plugins/providers", import.meta.url),
	);
	await cp(builtIn, providers, { recursive: true });
	const served = join(providers, "session-models.ts");
	const source = await readFile(served, "utf8");
	const anchor = "const models = self.get(SessionModelSet, { workspace, agents });";
	assert.ok(source.includes(anchor));
	await writeFile(
		served,
		source.replace(anchor, `if ((globalThis as any).modelsFail) throw new Error("no models today");\n${anchor}`),
	);
	await page.close(context);
	page = await openPage(
		{
			plugins: [plugins, TEST_MODEL_PROVIDER],
			leaveOut: ["providers"],
			shipped: [providers],
			as: owner,
			viewport: DESKTOP,
		},
		context,
	);
	at = await lab(page.server, page.as, { coordinator: ["Noted."], thread: ["Listed."] }, { repo: false });
	flag.modelsFail = true;
	try {
		await page.open(`${at.address}/-/~settings/general`);
		await has("[data-projects-settings] [data-projects-models-problem] button");
		await shot("settings-models-failed");
		await page.open("/?app=afzal.projects.app");
		await page.browser.click("[data-projects-make]");
		await has("[data-projects-new] [data-projects-models-problem] button");
		await shows("The default model");
		await shot("dialog-models-failed");

		await page.browser.type("#afzal-projects-name", "Without models");
		await page.browser.click("[data-projects-new] button[type=submit]:not(:disabled)");
		await shows("Ready to get started on Without models.");

		await page.open("/?app=afzal.projects.app");
		await page.browser.click("[data-projects-make]");
		await has("[data-projects-new] [data-projects-models-problem] button");
		flag.modelsFail = false;
		await page.browser.click("[data-projects-new] [data-projects-models-problem] button");
		await has('[data-projects-new] fieldset[data-providers-picker="pick"]');
		await page.browser.wait("document.querySelector('[data-projects-models-problem]') === null");
	} finally {
		delete flag.modelsFail;
	}
});
