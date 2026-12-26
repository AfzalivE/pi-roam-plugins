// The admission both plugins' objects share: a person present in the session. What they may do on its machine is checked
// at each call.
import { type AdmitSelf, allow, deny, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, givesTo } from "@earendil-works/pi-roam/v1/server";

const PRESENT = allow({});
const NOT_HERE = deny("not a person present in this session");

/** Admits a person with a row in session `session`. */
export function admitPresent(
	{ session }: { readonly session: SessionId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
) {
	const answers = givesTo(self, session, callerOfPrincipal(principal));
	return self.derive([answers], ([given]) =>
		principal.kind === "person" && Object.hasOwn(given, session) ? PRESENT : NOT_HERE,
	);
}
