// The matches' colors, as CSS custom highlights: the diffs' DOM stays as React made it. The page has one highlight per
// name, so each pane adds its own ranges and takes back only those.
import type { Match } from "./find.ts";

/** The names `review.module.css` styles. */
const ALL = "afzal-review-find";
const CURRENT = "afzal-review-find-current";

function add(name: string, ranges: readonly Range[], priority: number): () => void {
	const highlight = CSS.highlights.get(name) ?? new Highlight();
	highlight.priority = priority;
	CSS.highlights.set(name, highlight);
	for (const range of ranges) highlight.add(range);
	return () => {
		for (const range of ranges) highlight.delete(range);
	};
}

/** Colors `matches`, `current` stronger. Answers how to take them back. */
export function highlight(matches: readonly Match[], current: Match | undefined): () => void {
	const all = add(
		ALL,
		matches.map(({ range }) => range),
		0,
	);
	const one = add(CURRENT, current === undefined ? [] : [current.range], 1);
	return () => {
		all();
		one();
	};
}
