// Each app's icon: from its `icon` (an app or an image file), else the app its command opens, else the installed app of
// its name. Drawn into PNGs in the cache folder, kept until the file they come from changes.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { openTarget } from "./app-command.ts";
import type { App } from "./contract.ts";
import { installedApps, run } from "./mac.ts";

/** The icon of each app, a PNG's data URL; `null` where none is found. `dir` keeps the PNGs. */
export async function iconsOf(
	apps: readonly App[],
	{ home, path, dir }: { readonly home: string; readonly path: string; readonly dir: string },
): Promise<(string | null)[]> {
	const sources = await sourcesOf(apps, home, path);
	if (sources.every((source) => source === undefined)) return apps.map(() => null);
	await mkdir(dir, { recursive: true });
	const drawn = await run("osascript", ["-l", "JavaScript", "-e", DRAW, dir, ...sources.map((each) => each ?? "")]);
	const names = drawn.stdout.trim().split("\n");
	return Promise.all(
		apps.map(async (_app, at) => {
			const name = names[at];
			if (name === undefined || name === "-") return null;
			return `data:image/png;base64,${await readFile(join(dir, name), "base64")}`;
		}),
	);
}

/** The app or image file each app's icon comes from. */
async function sourcesOf(apps: readonly App[], home: string, path: string): Promise<(string | undefined)[]> {
	const installed = await installedApps(home);
	const named = (name: string) => {
		const lower = name.toLowerCase();
		const names = [...installed.keys()];
		const found =
			names.find((each) => each.toLowerCase() === lower) ??
			names.find((each) => each.toLowerCase().startsWith(`${lower} `));
		return found === undefined ? undefined : installed.get(found);
	};
	const fromHome = (file: string) => file.replace(/^~(?=\/|$)/, home);
	const bundles = await bundlesOf(
		apps.map(({ command }) => (command.trim().split(/\s+/)[0] ?? "").replace(/^["']|["']$/g, "")),
		path,
	);
	return apps.map(({ name, command, icon }, at) => {
		if (icon !== undefined) return fromHome(icon);
		const target = openTarget(command);
		if (target !== undefined) return target.includes("/") ? fromHome(target) : named(target);
		return bundles[at] ?? named(name);
	});
}

/** The app bundle holding each program, through links: the `zed` command is in Zed.app. */
async function bundlesOf(programs: readonly string[], path: string): Promise<(string | undefined)[]> {
	const script =
		'for w; do printf "%s\\n" "$(p=$(command -v -- "$w" 2>/dev/null) && readlink -f -- "$p" 2>/dev/null)"; done';
	const env = { ...process.env, PATH: path };
	const found = await run("/bin/sh", ["-c", script, "open-in", ...programs], { env }).catch(() => undefined);
	const lines = found?.stdout.split("\n") ?? [];
	return programs.map((_program, at) => /^(.*?\.app)\//.exec(lines[at] ?? "")?.[1]);
}

/**
 * For osascript: draws the icon of each file (an app, or an image) into the folder given first, and prints one PNG name
 * per file ("-": no such file). A name holds the file's path and time, so a changed file is drawn again.
 */
const DRAW = `ObjC.import("AppKit");
function run(argv) {
	const [dir, ...files] = argv, fm = $.NSFileManager.defaultManager;
	return files.map((src) => {
		if (!src || !fm.fileExistsAtPath(src)) return "-";
		const time = fm.attributesOfItemAtPathError(src, $()).fileModificationDate.timeIntervalSince1970;
		let hash = 5381;
		for (const c of src) hash = (hash * 33 + c.charCodeAt(0)) >>> 0;
		const file = hash.toString(36) + "-" + Math.round(time) + ".png", dst = dir + "/" + file;
		if (!fm.fileExistsAtPath(dst)) {
			let image = /\\.app\\/?$/.test(src) ? null : $.NSImage.alloc.initWithContentsOfFile(src);
			if (!image || image.isNil()) image = $.NSWorkspace.sharedWorkspace.iconForFile(src);
			const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, 64, 64, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
			$.NSGraphicsContext.saveGraphicsState;
			$.NSGraphicsContext.setCurrentContext($.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep));
			image.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, 64, 64), $.NSZeroRect, $.NSCompositingOperationSourceOver, 1);
			$.NSGraphicsContext.restoreGraphicsState;
			rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({})).writeToFileAtomically(dst, true);
		}
		return file;
	}).join("\\n");
}`;
