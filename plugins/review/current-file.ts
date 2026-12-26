// The file at the top of the diffs, which the file list marks: the one picked, until the reader scrolls on.
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

/** `listed`: what the diffs list; another one is looked at anew. */
export function useCurrentFile(diffs: RefObject<HTMLElement | null>, listed: unknown) {
	const [current, setCurrent] = useState<string>();
	// A file near the end can't come to the top: it stays marked where it was picked.
	const picked = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: another list has other sections.
	useEffect(() => {
		const element = diffs.current;
		if (element === null) return;
		let frame: number | undefined;
		const look = () => {
			frame = undefined;
			if (picked.current) return;
			const top = element.getBoundingClientRect().top + 1;
			let found: HTMLElement | undefined;
			for (const section of element.querySelectorAll<HTMLElement>("[data-review-file]")) {
				if (found !== undefined && section.getBoundingClientRect().top > top) break;
				found = section;
			}
			setCurrent(found?.dataset.reviewFile);
		};
		const later = () => {
			frame ??= requestAnimationFrame(look);
		};
		const release = () => {
			picked.current = false;
		};
		const stopped = new AbortController();
		const options = { passive: true, signal: stopped.signal };
		element.addEventListener("scroll", later, options);
		for (const type of ["wheel", "touchstart", "pointerdown", "keydown"])
			element.addEventListener(type, release, options);
		later();
		return () => {
			stopped.abort();
			if (frame !== undefined) cancelAnimationFrame(frame);
		};
	}, [diffs, listed]);
	const pick = useCallback((path: string) => {
		picked.current = true;
		setCurrent(path);
	}, []);
	return { current, pick };
}
