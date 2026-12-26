// The Review pane on a real Pi, page and repository.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { DESKTOP, type OpenedPage, openPage, owner, person, refused } from "@earendil-works/pi-roam/v1/testing";
import { Vcs } from "@earendil-works/pi-roam/v1/vcs";
import { pluginsCopy, sessionIn, type TestSession } from "../../shared/test-session.ts";
import { ReviewRepo } from "../contract.ts";

let page: OpenedPage;
let plugins: string;
let folder: string;
let at: TestSession;

const git = (...args: string[]) => execFileSync("git", ["-C", folder, ...args], { encoding: "utf8" });
const put = (file: string, text: string) => writeFile(join(folder, file), text);
const commitAll = (message: string) => {
	git("add", "-A");
	git("commit", "-q", "-m", message);
};
const lines = (word: string, count = 80) =>
	Array.from({ length: count }, (_, line) => `const ${word}${line} = ${line};\n`).join("");
const name = (index: number) => `file-${String(index).padStart(2, "0")}.ts`;

beforeEach(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "review-")));
	execFileSync("git", ["init", "-q", "-b", "main", folder]);
	git("config", "user.name", "T");
	git("config", "user.email", "t@example.com");
	git("config", "commit.gpgSign", "false");
	plugins = await pluginsCopy();
});

afterEach(async () => {
	await page?.close(context);
	await rm(dirname(plugins), { recursive: true, force: true });
	await rm(folder, { recursive: true, force: true });
});

async function start(width = 1600) {
	page = await openPage(
		{ plugins: [plugins], as: owner, viewport: { ...DESKTOP, width }, ownServer: "its own plugins" },
		context,
	);
	at = await sessionIn(page.server, folder, context);
}

const wait = (expression: string) => page.browser.wait(expression);
const has = (selector: string) => `document.querySelector(${JSON.stringify(selector)}) !== null`;
const text = (selector: string) => `document.querySelector(${JSON.stringify(selector)})?.textContent`;
const files = () =>
	page.browser.evaluate<string[]>(
		`[...document.querySelectorAll("[data-review-tree-file]")].map((each) => each.dataset.reviewTreeFile)`,
	);
const shot = async (file: string) => {
	if (process.env.SHOTS) await page.browser.screenshot(join(process.env.SHOTS, file));
};
const open = () => page.open(at.address.replace("?", "/-/~side/afzal.review.pane?"));

describe("the pane", () => {
	const BAR = "[data-review-find] input";
	const FILES = 12;
	const key = (options: string) =>
		page.browser.evaluate(
			`document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ${options} }))`,
		);
	const count = (words: string) => wait(`${text("[data-review-find-count]")} === ${JSON.stringify(words)}`);
	/** The current match is in the diffs' view, in `file`. */
	const currentIn = (file: string) =>
		wait(`(() => {
			const [range] = CSS.highlights.get("afzal-review-find-current") ?? [];
			if (!range) return false;
			const at = range.getBoundingClientRect();
			const view = document.querySelector("[data-review-diffs]").getBoundingClientRect();
			const section = range.startContainer.parentElement.closest("[data-review-file]");
			return section.dataset.reviewFile === ${JSON.stringify(file)} && at.top >= view.top && at.bottom <= view.bottom;
		})()`);

	beforeEach(async () => {
		for (let index = 0; index < FILES; index++) await put(name(index), lines("before"));
		commitAll("Start");
		for (let index = 0; index < FILES; index++) await put(name(index), lines("after"));
		await put(name(3), `${lines("after")}const Needle = "a(b";\n`);
		await put(name(11), `${lines("after")}const needle = 1;\n`);
	});

	it("finds text in diffs not scrolled to, and steps through it", async () => {
		await start();
		await open();
		await wait(`document.querySelectorAll("[data-review-tree-file]").length === ${FILES}`);
		const composer = `[...document.querySelectorAll("textarea, [contenteditable=true]")].find((each) => !each.closest("[data-review-pane]"))`;
		await wait(`${composer} !== undefined`);
		await page.browser.evaluate(`${composer}.focus()`);
		// In the chat it is the browser's.
		await key(`key: "f", code: "KeyF", metaKey: true`);
		assert.equal(await page.browser.evaluate(`document.activeElement === ${composer}`), true);
		await page.browser.click("[data-review-diff] [data-change]");
		await key(`key: "f", code: "KeyF", metaKey: true`);
		await wait(`document.activeElement === document.querySelector(${JSON.stringify(BAR)})`);
		await page.browser.type(BAR, "needle");
		await count("1 of 2");
		await currentIn(name(3));
		await shot("review-find.png");
		await key(`key: "Enter"`);
		await count("2 of 2");
		await currentIn(name(11));
		await key(`key: "Enter"`);
		await currentIn(name(3));
		await key(`key: "Escape"`);
		await wait(`!(${has("[data-review-find-count]")})`);
		await page.browser.type(BAR, "a(b");
		await count("1 of 1");
	});

	it("keeps a narrow pane's file list open after a pick, until its bar is clicked", async () => {
		await start(900);
		await open();
		const shown = `document.querySelector("[data-review-file-list]")?.getBoundingClientRect().height > 0`;
		await wait(shown);
		await page.browser.click(`[data-review-tree-file="${name(1)}"]`);
		await wait(`document.querySelector('[data-review-tree-file="${name(1)}"]').ariaCurrent === "true"`);
		assert.ok(await page.browser.evaluate(shown));
		await page.browser.click("[data-review-navigator]");
		await wait(`!(${shown})`);
	});

	it("keeps Viewed across a reload, and drops it as the file changes under the open pane", async () => {
		await start(2100);
		await open();
		const box = `[data-review-file="${name(0)}"] [data-review-viewed]`;
		const checked = `document.querySelector(${JSON.stringify(box)})?.checked`;
		await wait(has(`[data-review-file="${name(0)}"] [data-review-diff]`));
		await wait(`(() => {
			const list = document.querySelector("[data-review-file-list]").getBoundingClientRect();
			const diffs = document.querySelector("[data-review-diffs]").getBoundingClientRect();
			return list.width > 0 && diffs.right <= list.left && list.top < diffs.bottom;
		})()`);
		await shot("review.png");
		await page.browser.click(box);
		await wait(`${checked} === true`);
		await page.browser.reload();
		await wait(`${checked} === true`);
		// Every read of the reload is over: what follows is the pane's own look at the files.
		await wait(has(`[data-review-file="${name(1)}"] [data-review-diff]`));
		await page.browser.evaluate("new Promise((done) => setTimeout(done, 1500))");
		assert.equal(await page.browser.evaluate(checked), true);
		// The same count of lines: only the diff itself tells.
		await put(name(0), lines("other"));
		await wait(`${checked} === false`);
		await wait(`${text(`[data-review-file="${name(0)}"]`)}.includes("other0")`);
	});

	it("marks a file viewed from the list before its diff was read, and the diff's change still drops it", async () => {
		await start();
		await open();
		const file = name(FILES - 1);
		const box = `document.querySelector('[data-review-row-viewed="${file}"]')`;
		await wait(`${box} !== null`);
		await page.browser.evaluate(`${box}.click()`);
		// Its digest is in once the diff was read.
		await wait(`(() => {
			const kept = Object.keys(localStorage).find((key) => key.startsWith("afzal.review.viewed"));
			const marks = new Map(JSON.parse(localStorage.getItem(kept) ?? "[]"));
			return marks.size === 1 && [...marks.values()][0] !== "";
		})()`);
		await put(file, `${lines("other")}const needle = 1;\n`);
		await wait(`${box}.checked === false`);
	});

	it("folds a file from its head, which stays in view, and opens its tab from its name", async () => {
		await start();
		await open();
		const file = `[data-review-file="${name(0)}"]`;
		// Beside the name, where the folder goes.
		const beside = () =>
			page.browser.evaluate(`document.querySelector('${file} [data-review-open-file]').nextElementSibling.click()`);
		await wait(has(`${file} [data-review-diff]`));
		await page.browser.evaluate(`document.querySelector("[data-review-diffs]").scrollTop = 900`);
		await beside();
		await wait(`!(${has(`${file} [data-review-diff]`)})`);
		const top = await page.browser.evaluate<number>(
			`document.querySelector('${file}').getBoundingClientRect().top - document.querySelector("[data-review-diffs]").getBoundingClientRect().top`,
		);
		assert.ok(top >= -1 && top < 5, `the head is at ${top}`);
		assert.equal(await page.browser.evaluate(`location.pathname.includes("pi.files")`), false);
		await beside();
		await wait(has(`${file} [data-review-diff]`));
		await page.browser.click(`${file} [data-review-open-file]`);
		await wait(`location.pathname.includes("pi.files")`);
	});

	it("shares its comments with Pi's own pane", async () => {
		await start();
		await open();
		await wait(has(`[data-review-file="${name(0)}"] [data-review-line="new:1"]`));
		await page.browser.click(`[data-review-file="${name(0)}"] [data-review-line="new:1"]`);
		await page.browser.type("[data-review-file] textarea", "Why this?");
		await page.browser.evaluate(
			`[...document.querySelectorAll("[data-review-file] button")].find((each) => each.textContent === "Save").click()`,
		);
		await wait(has("[data-review-thread]"));
		await page.open(at.address.replace("?", "/-/~side/pi.vcs.changes?"));
		await wait(`${text("[data-vcs-thread]")}?.includes("Why this?")`);
	});
});

it("opens the lines a diff leaves out, and marks the file read in the list", async () => {
	const text = (changed: Record<number, string>) =>
		Array.from({ length: 200 }, (_, index) => `${changed[index + 1] ?? `line ${index + 1}`}\n`).join("");
	const deep = "app/src/main/kotlin/com/example/deep/section";
	await mkdir(join(folder, deep), { recursive: true });
	for (const file of ["Section.kt", "Other.kt"]) await put(`${deep}/${file}`, text({}));
	await put("notes.txt", "a\n");
	commitAll("Start");
	await put(`${deep}/Section.kt`, text({ 50: "fifty", 70: "seventy" }));
	await put(`${deep}/Other.kt`, text({ 100: "hundred" }));
	await put("new.json", "{}\n");
	await start(2100);
	await open();
	const section = `document.querySelector('[data-review-file="${deep}/Section.kt"]')`;
	const gaps = `[...${section}.querySelectorAll("[data-review-hunk]")].map((each) => each.textContent)`;
	const numbers = `[...${section}.querySelectorAll("[data-review-line]")].map((each) => each.textContent)`;
	await wait(`${section}?.querySelector("[data-review-hunk]")`);
	// 47 to 53 and 67 to 73 show; a gap of at most 20 lines only opens whole.
	const said = await page.browser.evaluate<string[]>(gaps);
	assert.equal(said.length, 3);
	assert.match(said[0]!, /^\+46 more lines\+10 ↓\+10 ↑/);
	assert.match(said[1]!, /^\+13 more lines(?!\+)/);
	assert.match(said[2]!, /^\+10 more lines/);
	const press = (gap: number, part: string) =>
		page.browser.evaluate(
			`${section}.querySelectorAll("[data-review-hunk]")[${gap}].querySelector('[data-review-gap="${part}"]').click()`,
		);
	await press(0, "up");
	await wait(`${gaps}[0].startsWith("+36 more lines")`);
	assert.equal(await page.browser.evaluate(`${numbers}[0]`), "37");
	await press(1, "all");
	await wait(`${gaps}.length === 2`);
	await press(1, "all");
	await wait(`${gaps}.length === 1`);
	const shown = await page.browser.evaluate<string[]>(numbers);
	// Each changed line shows twice: 37 to 200, each once, and the two old ones.
	assert.equal(shown.length, 200 - 37 + 1 + 2);
	assert.equal(shown.at(-1), "200");
	await press(0, "down");
	await wait(`${numbers}[0] === "1"`);
	await shot("review-layout.png");
	await page.browser.evaluate(`document.documentElement.dataset.colorScheme = "dark"`);
	await page.browser.evaluate("new Promise((done) => setTimeout(done, 300))");
	await shot("review-layout-dark.png");
	const current = `document.querySelector('[data-review-tree-file][aria-current="true"]')?.dataset.reviewTreeFile`;
	await wait(`${current} === "${deep}/Other.kt"`);
	await page.browser.evaluate(`(() => {
		const diffs = document.querySelector("[data-review-diffs]");
		diffs.scrollTop += ${section}.getBoundingClientRect().top - diffs.getBoundingClientRect().top + 20;
	})()`);
	await wait(`${current} === "${deep}/Section.kt"`);
	await page.browser.click('[data-review-tree-file="notes.txt"], [data-review-tree-file="new.json"]');
	await wait(`${current} === "new.json"`);
});

it("compares with the branch picked, and remembers it", async () => {
	await put("main.ts", "main\n");
	commitAll("Main");
	git("checkout", "-q", "-b", "model");
	await put("model.ts", "model\n");
	commitAll("Model");
	git("checkout", "-q", "-b", "list");
	await put("list.ts", "list\n");
	commitAll("List");
	await start();
	await open();
	await wait(`${text("[data-review-diffs]")} === "No uncommitted changes"`);
	await page.browser.click('[data-review-scope="branch"]');
	await wait(`document.querySelectorAll("[data-review-tree-file]").length === 2`);
	await page.browser.click("[data-review-base]");
	const model = `[...document.querySelectorAll('[role="option"]')].find((each) => each.textContent.includes("model"))`;
	await wait(`${model} !== undefined`);
	await shot("review-base.png");
	await page.browser.evaluate(`${model}.click()`);
	await wait(`document.querySelectorAll("[data-review-tree-file]").length === 1`);
	assert.deepEqual(await files(), ["list.ts"]);
	await page.browser.reload();
	await wait(`${text("[data-review-base]")}?.includes("model")`);
	git("branch", "-D", "model");
	await page.browser.reload();
	await wait(`document.querySelector("[data-review-pane]")?.textContent.includes("model is gone")`);
	await wait(`document.querySelectorAll("[data-review-tree-file]").length === 2`);
});

it("commits every change from the pane, with the repository's hooks", async () => {
	await put("a.ts", "a\n");
	commitAll("Start");
	await put("a.ts", "b\n");
	await put("new.ts", "new\n");
	await mkdir(join(folder, ".git/hooks"), { recursive: true });
	await writeFile(join(folder, ".git/hooks/pre-commit"), "#!/bin/sh\necho no commits today >&2\nexit 1\n");
	await chmod(join(folder, ".git/hooks/pre-commit"), 0o755);
	await start();
	await open();
	await wait(`document.querySelectorAll("[data-review-tree-file]").length === 2`);
	await page.browser.type("[data-review-commit] input", "Change a");
	await page.browser.click("[data-review-commit] button");
	await wait(`${text("[data-review-commit]")}?.includes("no commits today")`);
	await rm(join(folder, ".git/hooks/pre-commit"));
	// The failed one staged the files: the pane reads that before it commits again.
	await wait(`document.querySelector("[data-review-files][data-stale]") === null`);
	await page.browser.evaluate("new Promise((done) => setTimeout(done, 1000))");
	await page.browser.click("[data-review-commit] button");
	// The pane stays on Uncommitted, with its box, and shows the next change.
	await wait(`${text("[data-review-diffs]")} === "No uncommitted changes"`);
	assert.ok(await page.browser.evaluate(has("[data-review-commit]")));
	await shot("review-clean.png");
	assert.equal(git("log", "-1", "--format=%s").trim(), "Change a");
	assert.equal(git("status", "--porcelain"), "");
	await put("a.ts", "c\n");
	await wait(`document.querySelectorAll("[data-review-tree-file]").length === 1`);
});

it("discards a file from its row, once asked", async () => {
	await put("a.ts", "a\n");
	await put("b.ts", "b\n");
	commitAll("Start");
	await put("a.ts", "changed\n");
	await put("b.ts", "changed\n");
	await start();
	await open();
	await page.browser.click('[data-review-discard="a.ts"]');
	await wait(has("[data-review-ask]"));
	assert.equal(await readFile(join(folder, "a.ts"), "utf8"), "changed\n");
	await shot("review-discard.png");
	await page.browser.click("[data-review-discard-yes]");
	await wait(`!(${has("[data-review-ask]")})`);
	await wait(`document.querySelectorAll("[data-review-tree-file]").length === 1`);
	assert.deepEqual(await files(), ["b.ts"]);
	assert.equal(await readFile(join(folder, "a.ts"), "utf8"), "a\n");
});

it("shows each tab as the files are now, though it keeps what it read", async () => {
	await put("a.ts", "a\n");
	commitAll("Start");
	git("checkout", "-q", "-b", "work");
	await put("b.ts", "committed\n");
	commitAll("Add b");
	await put("a.ts", "first\n");
	await start();
	await open();
	const shows = (words: string) => wait(`${text("[data-review-diffs]")}?.includes(${JSON.stringify(words)})`);
	const hides = (words: string) => wait(`!${text("[data-review-diffs]")}?.includes(${JSON.stringify(words)})`);
	const tab = (scope: string) => page.browser.click(`[data-review-scope="${scope}"]`);
	await shows("first");
	await tab("branch");
	await shows("committed");
	await tab("uncommitted");
	await hides("committed");
	// Both tabs are read by now: neither may show this one's old text once the pane noticed.
	await put("a.ts", "other\n");
	await shows("other");
	await tab("branch");
	await shows("other");
	await hides("first");
	commitAll("Commit a");
	await tab("uncommitted");
	await wait(`${text("[data-review-diffs]")} === "No uncommitted changes"`);
});

it("opens on what was read ahead, then on the files as they are", async () => {
	await put("a.ts", "a\n");
	commitAll("Start");
	await put("a.ts", "ahead\n");
	await start();
	await page.open(at.address);
	// Read ahead as the session shows; nothing on the page says so.
	await page.browser.evaluate("new Promise((done) => setTimeout(done, 2000))");
	assert.equal(await page.browser.evaluate(has("[data-review-pane]")), false);
	await put("a.ts", "since then\n");
	// Within the page, as the + menu opens it. The first paint of the pane has its diff already.
	const first = await page.browser.evaluate<string>(`(async () => {
		history.pushState(null, "", ${JSON.stringify(at.address.replace("?", "/-/~side/afzal.review.pane?"))});
		dispatchEvent(new PopStateEvent("popstate"));
		while (!document.querySelector("[data-review-diffs]")) await new Promise(requestAnimationFrame);
		await new Promise(requestAnimationFrame);
		return document.querySelector("[data-review-diffs]").textContent;
	})()`);
	assert.match(first, /ahead/);
	await wait(`${text("[data-review-diffs]")}?.includes("since then")`);
});

describe("on the server", () => {
	type Ref = Parameters<Parameters<typeof page.server.host.root>[0]>[0];
	const as = <T>(call: (repo: Awaited<ReturnType<typeof repoOf>>) => Promise<T>, principal = page.as) =>
		page.server.host.root(async (ctx) => call(await repoOf(ctx)), context, { principal });
	const repoOf = async (ctx: Ref) => {
		const ref = await ctx.get(ReviewRepo, { session: at.session });
		const where = { machine: at.machine, folder };
		return {
			seen: () => ref.seen({ at: where }, ctx),
			commit: (seen: string) => ref.commit({ at: where, message: "M", seen }, ctx),
			discard: async (path: string, previous?: string) =>
				ref.discard(
					{ at: where, path, ...(previous ? { previous } : {}), seen: await ref.seen({ at: where }, ctx) },
					ctx,
				),
		};
	};

	it("discards one file only, however it changed", async () => {
		for (const file of ["edited", "staged", "deleted", "moved", "kept", "it's *"]) await put(file, `${file}\n`);
		commitAll("Start");
		for (const file of ["edited", "staged", "kept", "it's *"]) await put(file, "changed\n");
		git("add", "staged");
		await rm(join(folder, "deleted"));
		git("mv", "moved", "moved-to");
		await put("added", "added\n");
		git("add", "added");
		await put("untracked", "untracked\n");
		await put("untracked-too", "untracked\n");
		await start();
		await as(async (repo) => {
			for (const file of ["edited", "staged", "deleted", "added", "untracked", "it's *"]) await repo.discard(file);
			await repo.discard("moved-to", "moved");
		});
		for (const file of ["edited", "staged", "deleted", "moved", "it's *"])
			assert.equal(await readFile(join(folder, file), "utf8"), `${file}\n`);
		for (const file of ["added", "untracked", "moved-to"]) assert.ok(!existsSync(join(folder, file)), file);
		assert.equal(git("status", "--porcelain"), " M kept\n?? untracked-too\n");
	});

	it("reads the same patches as Pi's own review, all at once", async () => {
		const many = (word: string) => Array.from({ length: 60 }, (_, line) => `${word} ${line}\n`).join("");
		for (const file of ["edited", "with space", "naïve.txt", "gone", "moved", "mode", "cr", "b/ b/x"]) {
			await mkdir(dirname(join(folder, file)), { recursive: true });
			await put(file, many(file));
		}
		await writeFile(join(folder, "binary"), Buffer.from([0, 1, 2]));
		commitAll("Start");
		await put("edited", many("edited").replace("edited 30", "diff --git a/x b/x\n--- a/y\n+++ b/y"));
		await put("with space", `${many("with space")}more`);
		await put("naïve.txt", "new\n");
		await rm(join(folder, "gone"));
		git("mv", "moved", "moved to");
		await put("moved to", `${many("moved")}more\n`);
		await chmod(join(folder, "mode"), 0o755);
		await put("cr", many("cr").replaceAll("\n", "\r\n"));
		await put("b/ b/x", "x\n");
		await writeFile(join(folder, "binary"), Buffer.from([0, 3]));
		await put("fresh", "fresh\n");
		await put("fresh and empty", "");
		await put("large", many("large ".repeat(2000)));
		await start();
		await page.server.host.root(
			async (ctx) => {
				const where = { machine: at.machine, folder };
				const repo = await ctx.get(ReviewRepo, { session: at.session });
				const vcs = await ctx.get(Vcs, { session: at.session });
				for (const commit of [false, true]) {
					if (commit) commitAll("All of it");
					const range = commit
						? { from: git("rev-parse", "HEAD").trim(), to: git("rev-parse", "HEAD").trim() }
						: { from: "working", to: "working" };
					const { files, patches } = await repo.listing({ at: where, range }, ctx);
					assert.deepEqual(files, await vcs.files({ at: where, range }, ctx));
					const read = new Map(patches.map((patch) => [patch.path, patch.text]));
					for (const { path, previous } of files.files) {
						const alone = await vcs.patch({ at: where, range, path, ...(previous ? { previous } : {}) }, ctx);
						if (path === "large") assert.equal(read.get(path), undefined);
						else if (read.has(path)) assert.equal(read.get(path), alone.text, path);
						else assert.fail(`${path} was not read`);
					}
				}
			},
			context,
			{ principal: page.as },
		);
	});

	it("discards nothing outside the repository", async () => {
		await put("a", "a\n");
		commitAll("Start");
		const outside = `${folder}-outside`;
		await writeFile(outside, "mine\n");
		await start();
		await as(async (repo) => {
			await assert.rejects(repo.discard(`../${outside.split("/").at(-1)}`));
			await assert.rejects(repo.discard(outside));
		});
		assert.equal(await readFile(outside, "utf8"), "mine\n");
		await rm(outside);
	});

	it("refuses to commit files changed since they were seen, or in conflict", async () => {
		await put("a", "a\n");
		commitAll("Start");
		await put("a", "b\n");
		await start();
		await as(async (repo) => {
			const seen = await repo.seen();
			await put("a", "c\n");
			await refused(repo.commit(seen), "invalid", "changed");
			commitAll("Ours");
			git("checkout", "-q", "-b", "other", "HEAD~1");
			await put("a", "d\n");
			commitAll("Theirs");
			assert.throws(() => git("merge", "-q", "main"));
			await refused(repo.commit(await repo.seen()), "invalid", "conflicts");
		});
	});

	it("does nothing for a person without Use on the machine", async () => {
		await put("a", "a\n");
		await start();
		const viewer = await person(page.server, { name: "Vic", in: [at.session], role: "viewer" }, context);
		await as((repo) => refused(repo.seen(), "invalid", "noUse"), viewer);
	});
});
