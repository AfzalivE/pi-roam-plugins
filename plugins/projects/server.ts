// The Projects plugin on the server: its store, the project workspace kind and its hub, and the loop that follows them.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { AllProjects, Crossing, ProjectSessions, Question } from "./contract.ts";
import { serveHub } from "./hub.ts";
import { AllSessions, ProjectThings } from "./own.ts";
import { serveStore } from "./store.ts";
import { Everything, serveWatch } from "./watch.ts";

export default defineFacet((host, self) => {
	serveStore(host);
	serveSelections(host, [ProjectSessions, AllProjects, ProjectThings, AllSessions, Everything]);
	serveRequestTypes(self, [Question, Crossing]);
	serveHub(host);
	serveWatch(host);
});
