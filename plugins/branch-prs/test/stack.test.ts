import assert from "node:assert/strict";
import { it } from "node:test";
import { type Pull, stackOf } from "../stack.ts";

const pull = (number: number, headRefName: string, baseRefName: string, more: Partial<Pull> = {}): Pull => ({
	number,
	title: headRefName,
	state: "OPEN",
	isDraft: false,
	headRefName,
	baseRefName,
	url: `https://github.com/o/r/pull/${number}`,
	...more,
});
const numbers = (pulls: readonly Pull[], branch: string) => stackOf(pulls, branch).map((each) => each.number);

it("lists the stack bottom first, whichever branch of it is asked, and leaves others out", () => {
	const pulls = [pull(3, "c", "b"), pull(1, "a", "main"), pull(2, "b", "a"), pull(9, "other", "main")];
	assert.deepEqual(numbers(pulls, "a"), [1, 2, 3]);
	assert.deepEqual(numbers(pulls, "b"), [1, 2, 3]);
	assert.deepEqual(
		stackOf(pulls, "b").map((each) => each.current),
		[false, true, false],
	);
});

it("has nothing for a branch without a pull request", () => {
	assert.deepEqual(numbers([pull(1, "a", "main")], "main"), []);
});

it("takes a branch's open pull request over a newer closed one", () => {
	assert.deepEqual(numbers([pull(1, "a", "main"), pull(2, "a", "main", { state: "CLOSED" })], "a"), [1]);
});

it("ends on a cycle", () => {
	assert.deepEqual(numbers([pull(1, "a", "b"), pull(2, "b", "a")], "a"), [2, 1]);
});
