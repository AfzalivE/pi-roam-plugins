import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { plugin } from "@earendil-works/pi-roam/v1/web";

const reviewWeb = plugin("afzal.review");

/** The Review pane, a side entry of a session: the repository a conversation works in (none: the view's own). */
export const ReviewPaneToken = reviewWeb.sidePart<ConversationKey | undefined>("pane");
