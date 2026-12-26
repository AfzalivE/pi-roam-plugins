// The session the page shows and where its main conversation works, for a page hold: a title bar item sits outside the
// coding app's session frame, whose own header slot shows only where another app places the frame.
import { type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";

const INFO = ["info"] as const;

/** The session whose view the page shows; none on any other page, its Settings included. */
export function useShownSession(): SessionId | undefined {
	const route = useRoute();
	const workspace =
		route.kind === "target" && route.target.kind === "workspace" && route.face.kind !== "settings"
			? route.target.workspace
			: undefined;
	const hold = useWorkspace(workspace, INFO);
	if (workspace === undefined || hold.kind !== "ready" || hold.held.data.info.kind !== SessionWorkspace.name) return;
	return sessionOf(workspace);
}

/** `at` as a React key. */
export function locationKey(at: Location): string {
	return `${at.machine}\n${at.folder}`;
}
