// What the panes read, kept while the page is open. A repository `seen` the same has the same changes, and commits never
// change, so a tab picked again, or a pane opened again, shows at once.
import type { ChangedFiles, FilePatch, VcsRange } from "@earendil-works/pi-roam/v1/vcs";
import type { Listing, RepoRead } from "./contract.ts";

/** A range's files and the patches read so far. */
type Entry = { readonly files: ChangedFiles; readonly patches: Map<string, FilePatch> };

/** Ranges kept per repository folder: both tabs, now and before the last edits, and a few commits. */
const RANGES_MAX = 8;

/** One folder's reads. */
export class Reads {
	/** The last answer, by the base and the scope asked for: shown at once as the pane opens, then read anew. */
	readonly opened = new Map<string, RepoRead>();
	readonly #ranges = new Map<string, Entry>();

	get(range: VcsRange, seen: string): Entry | undefined {
		return this.#ranges.get(keyOf(range, seen));
	}

	put(range: VcsRange, seen: string, { files, patches }: Listing): Entry {
		const key = keyOf(range, seen);
		const entry = { files, patches: new Map(patches.map(({ path, text }) => [path, { text, cut: false }])) };
		this.#ranges.delete(key);
		this.#ranges.set(key, entry);
		for (const oldest of this.#ranges.keys()) {
			if (this.#ranges.size <= RANGES_MAX) break;
			this.#ranges.delete(oldest);
		}
		return entry;
	}

	/** Refresh: everything is read anew, whatever was `seen`. */
	clear(): void {
		this.#ranges.clear();
	}
}

const keyOf = ({ from, to }: VcsRange, seen: string) => `${from}..${to}${to === "working" ? `@${seen}` : ""}`;

const folders = new Map<string, Reads>();

/** The reads of session `session`'s folder `folder` on `machine`. */
export function readsOf(session: string, { machine, folder }: { readonly machine: string; readonly folder: string }) {
	const key = `${session}\n${machine}\n${folder}`;
	const reads = folders.get(key) ?? new Reads();
	folders.set(key, reads);
	return reads;
}
