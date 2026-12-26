// The shown session's changes, read once as it shows, so its Review pane opens on them.
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { locationKey, useShownSession } from "../shared/shown-session.ts";
import { loadBase } from "./base-picker.tsx";
import { ReviewRepo } from "./contract.ts";
import { useLoad } from "./load.ts";
import { openRepository } from "./open.ts";
import { readsOf } from "./reads.ts";

const NO_READ = [] as const;

/** The page hold: draws nothing. */
export function ReadAhead() {
	const session = useShownSession();
	return session === undefined ? null : <OfSession key={session} session={session} />;
}

function OfSession({ session }: { readonly session: SessionId }) {
	const where = useConversationLocation(session, undefined);
	if (where.kind !== "ready" || where.chosen === null) return null;
	return <OfFolder at={where.chosen} key={locationKey(where.chosen)} session={session} />;
}

function OfFolder({ session, at }: { readonly session: SessionId; readonly at: Location }) {
	const hold = useHeld(ReviewRepo, { session }, NO_READ);
	// A failure is the pane's to say, when it opens.
	useLoad(hold.kind === "ready" ? hold.held.plain : undefined, async (repo, ctx) => {
		const reads = readsOf(session, at);
		const base = loadBase(at);
		if (!reads.opened.has(base ?? "")) await openRepository(repo, reads, at, base, ctx);
		return true;
	});
	return null;
}
