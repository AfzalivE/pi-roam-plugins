// A value a component asks the server for: again when the key changes, the last answer kept until the next one is in.
import { type Context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";

/** The last answer: none yet, a value, or a refusal's words. */
export type Asked<T> =
	| { readonly kind: "loading" }
	| { readonly kind: "ready"; readonly value: T }
	| { readonly kind: "failed"; readonly error: string };

/** What `ask` answers for `key` (`undefined`: nothing to ask yet). */
export function useAsked<T>(key: string | undefined, ask: (ctx: Context) => Promise<T>): Asked<T> {
	const action = useAction();
	const [answer, setAnswer] = useState<Asked<T>>({ kind: "loading" });
	const run = useEffectEvent((signal: AbortSignal) => action.overlap((ctx) => ask(withAbortSignal(signal, ctx))));
	useEffect(() => {
		if (key === undefined) return;
		const aborted = new AbortController();
		void run(aborted.signal).then((result) => {
			if (aborted.signal.aborted) return;
			setAnswer(
				result.kind === "done" ? { kind: "ready", value: result.value } : { kind: "failed", error: result.error },
			);
		});
		return () => aborted.abort();
	}, [key]);
	return answer;
}
