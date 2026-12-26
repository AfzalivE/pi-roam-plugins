import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { PrsButton } from "./prs-button.tsx";

export default defineFacet((_host, self) => {
	pageHold(self, PrsButton);
	self.contribute(Translations, messages.translations);
});
