import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CallSplitIcon, command } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { FindInReview } from "./commands.ts";
import { ReviewPaneToken } from "./contract.web.ts";
import { messages } from "./messages.ts";
import { ReviewPane } from "./review-pane.tsx";
import { reviewRoute } from "./route.ts";

export default defineFacet((_host, self) => {
	command(self, FindInReview);
	self.contribute(SessionParts, [
		sidePart({
			token: ReviewPaneToken,
			title: messages.message("title"),
			icon: CallSplitIcon,
			component: ReviewPane,
			route: reviewRoute,
			// Drawing it again would read everything anew and drop the picks and the scroll.
			keepMounted: true,
		}),
	]);
	self.contribute(Translations, messages.translations);
});
