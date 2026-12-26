// Opening a session's worktree in an app of the Mac that runs Pi, and the list of those apps.
import {
	arr,
	lit,
	method,
	nul,
	obj,
	opt,
	Server,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { openInPlugin } from "./plugin.ts";

/** An app: its name, the command that gets the folder, and the app or image file its icon comes from. */
export const App = obj({
	name: str({ min: 1, max: 100 }),
	command: str({ min: 1, max: 2000 }),
	icon: opt(str({ min: 1, max: 2000 })),
});
export type App = Static<typeof App>;

/** The built-in last entry. */
export const FINDER: App = {
	name: "Finder",
	command: "open",
	icon: "/System/Library/CoreServices/Finder.app",
};

const Apps = arr(App, { max: 200 });

/**
 * The apps as the file has them; `version` names the file's content, for `save`; `problem`: why it can't be read (`""`:
 * it can). `none`: the caller can't open apps for this location.
 */
export const Listed = union([
	obj({ kind: lit("none") }),
	obj({ kind: lit("apps"), apps: Apps, version: str(), problem: str() }),
]);

export const OpenIn = openInPlugin.remote("open-in", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		apps: method(obj({ at: LocationInput }), Listed),
		/** Opens the worktree holding `at`'s folder in the listed app named `app`. */
		open: method(obj({ at: LocationInput, app: str() })),
		/** Replaces the list, refused when the file is no longer at `version`. */
		save: method(obj({ at: LocationInput, apps: Apps, version: str() })),
		/** The icon of each app, a PNG's data URL; `null` where none is found. */
		icons: method(obj({ at: LocationInput, apps: Apps }), arr(union([str(), nul()]))),
		/** The names of the apps installed on the Mac. */
		installed: method(obj({ at: LocationInput }), arr(str())),
	},
});
