// The branch the changes are compared with, picked in the command menu, and kept in this browser per folder.
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { ErrorLine, type PlainAccess, useMessages } from "@earendil-works/pi-roam/v1/web";
import { CommandGroup, CommandItem, useCommandMenuQuery } from "@earendil-works/pi-roam/v1/web/commands";
import { useAsked } from "../shared/use-asked.ts";
import type { ReviewRepo } from "./contract.ts";
import { messages } from "./messages.ts";

export type Repo = PlainAccess<typeof ReviewRepo>;

const keyOf = ({ machine, folder }: LocationInput) => `afzal.review.base:${machine}:${folder}`;

export const loadBase = (at: LocationInput) => localStorage.getItem(keyOf(at)) ?? undefined;

export function saveBase(at: LocationInput, base: string | undefined): void {
	if (base === undefined) localStorage.removeItem(keyOf(at));
	else localStorage.setItem(keyOf(at), base);
}

const LISTED_MAX = 100;

/** The command menu's page: the default branch, then every other branch that matches the query. */
export function BaseChoices({
	repo,
	at,
	onPick,
}: {
	readonly repo: Repo;
	readonly at: LocationInput;
	readonly onPick: (base: string | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const words = useCommandMenuQuery().toLowerCase().split(/\s+/).filter(Boolean);
	const refs = useAsked("refs", (ctx) => repo.refs({ at }, ctx));
	const listed =
		refs.kind === "ready" ? refs.value.filter((ref) => words.every((word) => ref.toLowerCase().includes(word))) : [];
	return (
		<CommandGroup title={messages.message("compareWith")}>
			{refs.kind === "failed" ? <ErrorLine text={refs.error} /> : null}
			{words.length === 0 ? <CommandItem onPick={() => onPick(undefined)} title={t("defaultBranch")} /> : null}
			{listed.slice(0, LISTED_MAX).map((ref) => (
				<CommandItem key={ref} onPick={() => onPick(ref)} title={ref} />
			))}
		</CommandGroup>
	);
}
