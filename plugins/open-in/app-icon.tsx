import { AppsIcon } from "@earendil-works/pi-roam/v1/web";

/** An app's icon (a data URL), or a plain glyph while it has none. */
export function AppIcon({ src }: { readonly src: string | null | undefined }) {
	return src ? <img alt="" height={20} src={src} width={20} /> : <AppsIcon />;
}
