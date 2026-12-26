// The unchanged lines a diff leaves out (`withGaps`): before each hunk, and after the last one where the file may go on,
// a row says how many and opens them. The opened ones come from the file's whole patch, whose changes are the same.
import type { DiffRow, ParsedPatch } from "./patch.ts";

/** How many lines of each gap are open, by the gap's key: under the lines above it, and over the ones below it. */
export type OpenedGaps = ReadonlyMap<string, { readonly top: number; readonly bottom: number }>;

/** The lines left out at a place; `hidden`: how many (`undefined`: not known at a file's end until it is read). */
export type Gap = { readonly key: string; readonly hidden: number | undefined };

/** What a gap's button opens: all of it, or `STEP` more lines from its top or its bottom. */
export type GapPart = "all" | "down" | "up";

export const STEP = 10;

/** A gap of at most this many lines only opens whole. */
export const WHOLE_MAX = 20;

export function openGap(opened: OpenedGaps, { key, hidden }: Gap, part: GapPart): OpenedGaps {
	const { top, bottom } = opened.get(key) ?? { top: 0, bottom: 0 };
	const more =
		part === "up"
			? { top, bottom: bottom + STEP }
			: { top: part === "all" && hidden !== undefined ? Number.POSITIVE_INFINITY : top + STEP, bottom };
	return new Map(opened).set(key, more);
}

/** New-side lines `from` up to `to` (not included; `undefined`: the file's end, not known). */
type Span = { readonly key: string; readonly section: string; readonly from: number; readonly to: number | undefined };

/**
 * `patch` with a row per gap in place of its hunks' heads, and the lines `opened` in them once `whole`, the file's patch
 * with every line, is there. `goesOn`: the file may have lines after the last hunk.
 */
export function withGaps(
	patch: ParsedPatch,
	whole: ParsedPatch | undefined,
	opened: OpenedGaps,
	goesOn: boolean,
): ParsedPatch {
	const spans = spansOf(patch.rows, whole, goesOn);
	if (whole === undefined) {
		const rows: DiffRow[] = [];
		let at = 0;
		for (const row of patch.rows) {
			if (row.kind === "line") rows.push(row);
			else rows.push(...gapRow(spans[at++]!, { top: 0, bottom: 0 }));
		}
		const end = spans[at];
		if (end !== undefined) rows.push(...gapRow(end, { top: 0, bottom: 0 }));
		return { ...patch, rows };
	}
	const rows: DiffRow[] = [];
	let at = 0;
	let said = false;
	for (const row of whole.rows) {
		if (row.kind === "hunk") continue;
		const line = row.change === "same" ? row.new! : undefined;
		while (line !== undefined && at < spans.length && line >= (spans[at]!.to ?? Number.POSITIVE_INFINITY)) {
			at++;
			said = false;
		}
		const span = spans[at];
		if (line === undefined || span === undefined || line < span.from) {
			rows.push(row);
			continue;
		}
		const open = opened.get(span.key) ?? { top: 0, bottom: 0 };
		if (line < span.from + open.top || line >= span.to! - open.bottom) rows.push(row);
		else if (!said) {
			said = true;
			rows.push(...gapRow(span, open));
		}
	}
	return { ...whole, notes: patch.notes, rows };
}

/** The gaps of `rows`: one before each hunk, in order, maybe empty, then the one at the file's end if any. */
function spansOf(rows: readonly DiffRow[], whole: ParsedPatch | undefined, goesOn: boolean): Span[] {
	const spans: Span[] = [];
	let next = 1;
	let trailing = 0;
	for (const row of rows) {
		if (row.kind === "hunk") {
			spans.push({ key: `${row.newStart}`, section: row.section, from: next, to: Math.max(next, row.newStart) });
			trailing = 0;
			continue;
		}
		if (row.new !== undefined) next = row.new + 1;
		trailing = row.change === "same" ? trailing + 1 : 0;
	}
	// A hunk ends with fewer than git's three unchanged lines only at the end of the file.
	if (goesOn && trailing >= 3)
		spans.push({ key: "end", section: "", from: next, to: whole === undefined ? undefined : whole.new.length + 1 });
	return spans;
}

function gapRow({ key, section, from, to }: Span, open: { readonly top: number; readonly bottom: number }): DiffRow[] {
	const hidden = to === undefined ? undefined : to - from - open.top - open.bottom;
	if (hidden !== undefined && hidden <= 0) return [];
	return [{ kind: "hunk", oldStart: from, newStart: from, section, gap: { key, hidden } }];
}
