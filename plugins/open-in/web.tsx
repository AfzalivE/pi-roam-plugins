import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { command, pageHold } from "@earendil-works/pi-roam/v1/web";
import { CustomizeApps, OpenInApp } from "./commands.ts";
import { messages } from "./messages.ts";
import { OpenInButton } from "./open-in-button.tsx";

export default defineFacet((_host, self) => {
	command(self, OpenInApp);
	command(self, CustomizeApps);
	pageHold(self, OpenInButton);
	self.contribute(Translations, messages.translations);
});
