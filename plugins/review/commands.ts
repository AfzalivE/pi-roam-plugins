import { type Command, SearchIcon } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { reviewPlugin } from "./plugin.ts";

/** Find in changes: the find bar of the Review pane the focus is in. */
export const FindInReview: Command = {
	id: reviewPlugin.id("find"),
	title: messages.message("find"),
	icon: SearchIcon,
	keys: ["mod+f"],
};
