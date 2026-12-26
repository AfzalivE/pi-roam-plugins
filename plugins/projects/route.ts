// What a project's page shows, as the app's piece of the address: the pane's tab or thread, and the settings' page.
import { checkValue, SessionId } from "@earendil-works/pi-roam/v1";
import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export const TABS = ["threads", "context", "scheduled", "view"] as const;
export type Tab = (typeof TABS)[number];
export const SECTIONS = ["general", "notifications", "memory", "environment", "usage", "advanced"] as const;
export type SectionName = (typeof SECTIONS)[number];

export type Place =
	| { readonly kind: "tab"; readonly tab: Tab }
	| { readonly kind: "thread"; readonly session: SessionId }
	| { readonly kind: "settings"; readonly section: SectionName }
	/** The start with the New project dialog open, to go on with a session's work. */
	| { readonly kind: "from"; readonly session: SessionId }
	/** What another kind of place below the project shows: its own view's piece. */
	| { readonly kind: "inner" };

export const START: Place = { kind: "tab", tab: "threads" };

export const projectRoute: RouteShape<Place> = {
	parse: ([first, second, ...rest]) => {
		if (first === undefined) return { value: START, inner: [] };
		if (!first.startsWith("~"))
			return { value: { kind: "inner" }, inner: [first, ...(second === undefined ? [] : [second]), ...rest] };
		if (rest.length > 0) return undefined;
		const name = first.slice(1);
		if (name === "thread" && second !== undefined && checkValue(SessionId, second) === undefined)
			return { value: { kind: "thread", session: second as SessionId }, inner: [] };
		if (name === "from" && second !== undefined && checkValue(SessionId, second) === undefined)
			return { value: { kind: "from", session: second as SessionId }, inner: [] };
		if (name === "settings") {
			const section = SECTIONS.find((one) => one === (second ?? "general"));
			return section === undefined ? undefined : { value: { kind: "settings", section }, inner: [] };
		}
		const tab = second === undefined ? TABS.find((one) => one === name) : undefined;
		return tab === undefined ? undefined : { value: { kind: "tab", tab }, inner: [] };
	},
	format: (place) => {
		switch (place.kind) {
			case "tab":
				return place.tab === "threads" ? [] : [`~${place.tab}`];
			case "thread":
				return ["~thread", place.session];
			case "from":
				return ["~from", place.session];
			case "settings":
				return ["~settings", place.section];
			case "inner":
				return [];
		}
	},
};
