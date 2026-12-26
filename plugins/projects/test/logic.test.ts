import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cronWords, isZone, nextRun, parseCron } from "../cron.ts";
import { lookOf, slugOf } from "../look.ts";
import { groupOf, resolvesItself } from "../state.ts";

const open = { state: "open", draft: false, approved: false, merging: false } as const;
const idle = { run: "idle", resolved: false, waiting: false, pull: null } as const;
const next = (cron: string, zone: string, after: string) => {
	const at = nextRun(parseCron(cron)!, zone, Date.parse(after));
	return at === undefined ? undefined : new Date(at).toISOString();
};

describe("a thread's group", () => {
	it("follows its run, its question and its pull request", () => {
		assert.equal(groupOf(idle), "idle");
		assert.equal(groupOf({ ...idle, run: "busy" }), "working");
		assert.equal(groupOf({ ...idle, run: "failed" }), "waiting");
		assert.equal(groupOf({ ...idle, pull: open }), "review");
		assert.equal(groupOf({ ...idle, pull: { ...open, draft: true } }), "idle");
		assert.equal(groupOf({ ...idle, pull: { ...open, approved: true, merging: true } }), "landing");
		assert.equal(groupOf({ ...idle, run: "busy", waiting: true, pull: open }), "waiting");
		assert.equal(groupOf({ ...idle, waiting: true, resolved: true }), "resolved");
	});

	it("resolves itself once merged or a week quiet, never while it waits or its pull request is open", () => {
		const week = 7 * 86_400_000;
		assert.equal(resolvesItself({ ...idle, pull: { ...open, state: "merged" } }, 0, 1), true);
		assert.equal(resolvesItself(idle, 0, week + 1), true);
		assert.equal(resolvesItself(idle, 0, week), false);
		assert.equal(resolvesItself({ ...idle, waiting: true }, 0, week * 2), false);
		assert.equal(resolvesItself({ ...idle, pull: open }, 0, week * 2), false);
	});
});

describe("a schedule", () => {
	it("runs next at its wall clock time, across a clock change", () => {
		assert.equal(next("0 9 * * 1", "Europe/Lisbon", "2026-12-26T14:00:00Z"), "2026-12-28T09:00:00.000Z");
		assert.equal(next("0 9 * * *", "America/New_York", "2026-03-07T15:00:00Z"), "2026-03-08T13:00:00.000Z");
		assert.equal(next("*/15 * * * *", "UTC", "2026-01-01T00:15:00Z"), "2026-01-01T00:30:00.000Z");
		assert.equal(next("0 0 29 2 *", "UTC", "2026-01-01T00:00:00Z"), "2028-02-29T00:00:00.000Z");
		assert.equal(next("0 0 30 2 *", "UTC", "2026-01-01T00:00:00Z"), undefined);
	});

	it("runs on either day field when both are given", () => {
		assert.equal(next("0 0 13 * 5", "UTC", "2026-01-01T00:00:00Z"), "2026-01-02T00:00:00.000Z");
	});

	it("refuses what is no expression or zone", () => {
		for (const text of ["", "0 9 * *", "60 9 * * 1", "0 9 * * mon", "0 9-8 * * 1", "*/0 * * * *"])
			assert.equal(parseCron(text), undefined, text);
		assert.equal(isZone("Europe/Lisbon"), true);
		assert.equal(isZone("Lisbon"), false);
	});

	it("says itself in words", () => {
		assert.equal(cronWords("0 9 * * 1"), "Every Monday at 9:00 AM");
		assert.equal(cronWords("30 17 * * 1-5"), "Every weekday at 5:30 PM");
		assert.equal(cronWords("0 0 * * *"), "Every day at 12:00 AM");
		assert.equal(cronWords("5 * * * *"), "Every hour at :05");
		assert.equal(cronWords("0 9 1 * *"), "0 9 1 * *");
	});
});

describe("a project's look", () => {
	it("takes the icon its name's words name", () => {
		assert.equal(lookOf("Pi Roam Lab").icon, "shapes");
		assert.equal(lookOf("API performance").icon, "chart");
		assert.equal(lookOf("Zzz").icon, "project");
		assert.deepEqual(lookOf("Payments"), lookOf("Payments"));
	});

	it("makes a branch name of any title", () => {
		assert.equal(slugOf("Fix: the flaky (login) test!"), "fix-the-flaky-login-test");
		assert.equal(slugOf("日本語"), "thread");
	});
});
