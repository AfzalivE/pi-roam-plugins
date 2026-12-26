// The files marked Viewed, kept in this browser per repository. A mark is on a file's diff, not its path: it goes when
// the diff changes, and holds in every range that shows the same one.
import type { ChangedFile } from "@earendil-works/pi-roam/v1/vcs";

/** The marks: a digest of each marked diff by its file (`viewedKey`); `""` where the diff wasn't read. */
export type Viewed = ReadonlyMap<string, string>;

const MARKS_MAX = 2000;

/** What the file list alone knows of a diff: another count of lines is another diff. */
export const viewedKey = ({ path, status, additions, deletions }: ChangedFile) =>
	`${path}\n${status} +${additions} -${deletions}`;

export function loadViewed(repository: string): Viewed {
	try {
		return new Map(JSON.parse(localStorage.getItem(`afzal.review.viewed:${repository}`) ?? "[]"));
	} catch {
		return new Map();
	}
}

export function saveViewed(repository: string, viewed: Viewed): void {
	localStorage.setItem(`afzal.review.viewed:${repository}`, JSON.stringify([...viewed].slice(-MARKS_MAX)));
}

/** A digest (FNV-1a) of the lines patch `text` adds and removes: the same with All lines on. */
export function digest(text: string): string {
	let hash = 0x811c9dc5;
	const body = text.slice(Math.max(0, text.indexOf("\n@@")));
	for (const line of body.split("\n")) {
		if (line[0] !== "+" && line[0] !== "-") continue;
		for (let at = 0; at <= line.length; at++)
			hash = Math.imul(hash ^ (at === line.length ? 10 : line.charCodeAt(at)), 0x01000193);
	}
	return (hash >>> 0).toString(36);
}
