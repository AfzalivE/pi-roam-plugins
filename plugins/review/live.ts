// The pane kept as the files are: while it shows, it asks every few seconds whether they changed.
import { type Context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { useAction } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useEffect, useEffectEvent } from "react";

const LOOK_MS = 4000;

/** Calls `onChange` when `ask` answers other than `seen` while `pane` shows; `paused`: a read is under way. */
export function useLive(
	pane: RefObject<HTMLElement | null>,
	seen: string,
	paused: boolean,
	ask: (ctx: Context) => Promise<string>,
	onChange: () => void,
): void {
	const action = useAction();
	const look = useEffectEvent(async (signal: AbortSignal) => {
		if (document.hidden || !pane.current?.checkVisibility()) return;
		// A failed look is tried again at the next; Refresh says why.
		const now = await action.overlap((ctx) => ask(withAbortSignal(signal, ctx)));
		if (!signal.aborted && now.kind === "done" && now.value !== seen) onChange();
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: another `seen` starts the looks anew.
	useEffect(() => {
		if (paused) return;
		const stopped = new AbortController();
		let timer: ReturnType<typeof setTimeout>;
		const next = () => {
			timer = setTimeout(async () => {
				await look(stopped.signal);
				if (!stopped.signal.aborted) next();
			}, LOOK_MS);
		};
		next();
		return () => {
			clearTimeout(timer);
			stopped.abort();
		};
	}, [paused, seen]);
}
