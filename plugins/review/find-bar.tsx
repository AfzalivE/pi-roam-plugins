// The find bar over the diffs: it searches every diff the pane lists, so while it has a query the pane loads them all.
import { IconButton } from "@earendil-works/elanor-react";
import { CloseIcon, KeyboardArrowDownIcon, SearchIcon, useCommand, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { FindInReview } from "./commands.ts";
import { findIn, type Match, NOTHING, nearestTo, reveal } from "./find.ts";
import { highlight } from "./highlights.ts";
import { messages } from "./messages.ts";
import styles from "./review.module.css";

export function FindBar({
	diffs,
	query,
	onQuery,
}: {
	/** The scroller of the diffs. */
	readonly diffs: RefObject<HTMLElement | null>;
	readonly query: string;
	readonly onQuery: (query: string) => void;
}) {
	const { t } = useMessages(messages);
	const input = useRef<HTMLInputElement>(null);
	const [focused, setFocused] = useState(false);
	const [found, setFound] = useState(NOTHING);
	const [current, setCurrent] = useState<string>();
	const { matches } = found;
	const at = matches.findIndex(({ key }) => key === current);

	// A second Cmd-F, in the bar, is the browser's own find.
	useCommand(
		FindInReview,
		focused
			? undefined
			: () => {
					input.current?.focus();
					input.current?.select();
				},
	);

	// Diffs loading above the current match would push it away: it stays in view until the reader scrolls.
	const held = useRef(false);
	const show = (match: Match | undefined) => {
		held.current = match !== undefined;
		setCurrent(match?.key);
		if (match !== undefined && diffs.current !== null) reveal(diffs.current, match);
	};
	const search = (next: string) => {
		onQuery(next);
		if (diffs.current === null) return;
		const now = findIn(diffs.current, next);
		setFound(now);
		show(now.matches[nearestTo(diffs.current, now.matches)]);
	};
	const step = (by: 1 | -1) => {
		if (matches.length === 0 || diffs.current === null) return;
		show(matches[at < 0 ? nearestTo(diffs.current, matches) : (at + by + matches.length) % matches.length]);
	};
	const searchAgain = useEffectEvent((element: HTMLElement) => {
		const now = findIn(element, query);
		setFound(now);
		const same = now.matches.find(({ key }) => key === current);
		// The first match may be in a diff that just loaded.
		if (current === undefined) show(now.matches[nearestTo(element, now.matches)]);
		else if (held.current && same !== undefined) reveal(element, same);
	});

	// The diffs load, take colors and refresh under the bar: their matches are looked for again.
	useEffect(() => {
		const element = diffs.current;
		if (query === "" || element === null) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const observer = new MutationObserver(() => {
			timer ??= setTimeout(() => {
				timer = undefined;
				searchAgain(element);
			}, 100);
		});
		observer.observe(element, { childList: true, characterData: true, subtree: true });
		const release = (event: Event) => {
			if (event.isTrusted) held.current = false;
		};
		const stopped = new AbortController();
		for (const type of ["wheel", "touchstart", "pointerdown", "keydown"])
			element.addEventListener(type, release, { passive: true, signal: stopped.signal });
		return () => {
			observer.disconnect();
			clearTimeout(timer);
			stopped.abort();
		};
	}, [diffs, query]);

	useLayoutEffect(() => highlight(matches, matches[at]), [matches, at]);

	return (
		<search data-review-find="">
			<div className={styles.find}>
				<SearchIcon />
				<input
					aria-label={t("find")}
					className={styles.findInput}
					onBlur={() => setFocused(false)}
					onChange={(event) => search(event.target.value)}
					onFocus={() => setFocused(true)}
					onKeyDown={(event) => {
						if (event.nativeEvent.isComposing) return;
						if (event.key === "Enter") step(event.shiftKey ? -1 : 1);
						else if (event.key === "Escape" && query !== "") search("");
						else return;
						event.preventDefault();
						event.stopPropagation();
					}}
					placeholder={t("find")}
					ref={input}
					spellCheck={false}
					type="text"
					value={query}
				/>
				{query === "" ? null : (
					<>
						<span aria-live="polite" className={styles.findCount} data-review-find-count="">
							{matches.length === 0 ? t("noMatches") : t("matchCount", at + 1, matches.length, found.more)}
						</span>
						<IconButton
							aria-label={t("previous")}
							disabled={matches.length === 0}
							hierarchy="tertiary"
							onClick={() => step(-1)}
						>
							<KeyboardArrowDownIcon className={styles.up} />
						</IconButton>
						<IconButton
							aria-label={t("next")}
							disabled={matches.length === 0}
							hierarchy="tertiary"
							onClick={() => step(1)}
						>
							<KeyboardArrowDownIcon />
						</IconButton>
						<IconButton aria-label={t("clear")} hierarchy="tertiary" onClick={() => search("")}>
							<CloseIcon />
						</IconButton>
					</>
				)}
			</div>
			{query !== "" && found.folded > 0 ? <div className={styles.findNote}>{t("folded", found.folded)}</div> : null}
		</search>
	);
}
