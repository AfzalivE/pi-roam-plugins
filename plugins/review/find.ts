// Finding text in the diffs as they are drawn: their colors cut a line into several nodes, and draw it anew at any time.

/** A match in a drawn line, and the line's name, which finds it again once the line is drawn anew. */
export type Match = { readonly key: string; readonly range: Range };

export type Found = {
	readonly matches: readonly Match[];
	/** Whether there are more than `MATCHES_MAX`. */
	readonly more: boolean;
	/** Files whose diff is folded or held back, so not searched. */
	readonly folded: number;
};

export const NOTHING: Found = { matches: [], more: false, folded: 0 };

const MATCHES_MAX = 2000;

const sectionsOf = (diffs: HTMLElement) => [...diffs.querySelectorAll<HTMLElement>("section[data-review-file]")];

const isOpen = (section: HTMLElement) => section.querySelector('header [aria-expanded="true"]') !== null;

/** Where `query` is in `text`, ignoring case, as start and end offsets. */
export function placesIn(text: string, query: string): [number, number][] {
	if (query === "") return [];
	const pattern = new RegExp(query.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"), "giu");
	return [...text.matchAll(pattern)].map((found) => [found.index, found.index + found[0].length]);
}

/** Every match of `query` in the drawn `diffs`, in reading order. */
export function findIn(diffs: HTMLElement, query: string): Found {
	if (query === "") return NOTHING;
	const matches: Match[] = [];
	const sections = sectionsOf(diffs);
	const folded = sections.filter((each) => !isOpen(each) || each.querySelector("[data-review-show-large]")).length;
	for (const section of sections) {
		for (const row of section.querySelectorAll<HTMLElement>("[data-review-diff] [data-change]")) {
			// Split shows an unchanged line on both sides: its right one counts.
			if (row.dataset.change === "same" && row.nextElementSibling?.matches('[data-change="same"]') && isHalf(row))
				continue;
			const code = row.lastElementChild;
			if (code === null) continue;
			const places = placesIn(code.textContent, query);
			if (places.length === 0) continue;
			const line = row.querySelector<HTMLElement>("[data-review-line]")?.dataset.reviewLine;
			for (const [start, end] of places) {
				if (matches.length === MATCHES_MAX) return { matches, more: true, folded };
				const range = rangeIn(code, start, end);
				if (range) matches.push({ key: `${section.dataset.reviewFile}\n${line}\n${start}`, range });
			}
		}
	}
	return { matches, more: false, folded };
}

const isHalf = (row: HTMLElement) => row.closest("[data-review-diff]")?.getAttribute("data-review-diff") === "split";

/** The range of characters `start` to `end` of `element`'s text, which its colors cut into several nodes. */
function rangeIn(element: Element, start: number, end: number): Range | undefined {
	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	const range = document.createRange();
	let at = 0;
	let started = false;
	for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
		const next = at + (node.nodeValue?.length ?? 0);
		if (!started && start < next) {
			range.setStart(node, start - at);
			started = true;
		}
		if (started && end <= next) {
			range.setEnd(node, end - at);
			return range;
		}
		at = next;
	}
	return undefined;
}

/** The first match at or below the top of the diffs' view, else the first. */
export function nearestTo(diffs: HTMLElement, matches: readonly Match[]): number {
	const top = diffs.getBoundingClientRect().top;
	return Math.max(
		0,
		matches.findIndex(({ range }) => range.getBoundingClientRect().top >= top),
	);
}

/** Scrolls `match` into the middle of the diffs. */
export function reveal(diffs: HTMLElement, match: Match): void {
	// The pane holds a file picked in its list at the top until the reader scrolls: this is the reader scrolling.
	diffs.dispatchEvent(new Event("wheel"));
	match.range.startContainer.parentElement?.scrollIntoView({ block: "center", inline: "nearest" });
}
