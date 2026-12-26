// A file's icon by its kind (Lucide's file icons; Kotlin its own mark), in its language's color, from herdr-app-mods.
import styles from "./review.module.css";

const CODE: Readonly<Record<string, string>> = {
	kt: "#7F52FF",
	kts: "#7F52FF",
	java: "#ED8B00",
	scala: "#DC322F",
	groovy: "#4298B8",
	gradle: "#5CB4C9",
	py: "#3776AB",
	go: "#00ADD8",
	swift: "#F05138",
	rs: "#DEA584",
	c: "#5C8DBC",
	h: "#5C8DBC",
	cpp: "#00599C",
	cc: "#00599C",
	hpp: "#00599C",
	m: "#438EFF",
	mm: "#438EFF",
	cs: "#9B4F96",
	fs: "#378BBA",
	js: "#E5C447",
	mjs: "#E5C447",
	cjs: "#E5C447",
	jsx: "#61DAFB",
	ts: "#3178C6",
	tsx: "#3178C6",
	mts: "#3178C6",
	dart: "#0175C2",
	rb: "#CC342D",
	php: "#777BB4",
	lua: "#6B8FD6",
	zig: "#F7A41D",
	ex: "#9B6BB3",
	exs: "#9B6BB3",
	erl: "#A90533",
	hs: "#8F7CC4",
	ml: "#EC6813",
	jl: "#9558B2",
	r: "#276DC3",
	pl: "#39457E",
	nix: "#7EBAE4",
	tf: "#844FBA",
	prisma: "#5A67D8",
	sql: "#E38C00",
	vue: "#41B883",
	svelte: "#FF3E00",
	astro: "#FF5D01",
	html: "#E34C26",
	css: "#563D7C",
	scss: "#C6538C",
	luau: "#00A2FF",
	xml: "",
	yml: "",
	yaml: "",
	toml: "",
	ini: "",
	properties: "",
};
const TEXT: Readonly<Record<string, string>> = { md: "#519ABA", mdx: "#519ABA", txt: "", rst: "", adoc: "" };
const SCRIPT: Readonly<Record<string, string>> = {
	sh: "#89E051",
	bash: "#89E051",
	zsh: "#89E051",
	fish: "#89E051",
	ps1: "#5391FE",
};
const IMAGE = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp", "avif"]);

const SHEET = "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4";
const PATHS = {
	kotlin: "M20 20H4V4h16L12 12Z",
	file: SHEET,
	code: `${SHEET}M10 12.5 8 15l2 2.5M14 12.5l2 2.5-2 2.5`,
	text: `${SHEET}M10 9H8M16 13H8M16 17H8`,
	script: `${SHEET}M8 16l2-2-2-2M12 18h4`,
	image: `${SHEET}M8 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M20 17l-1.296-1.296a2.41 2.41 0 0 0-3.408 0L9 22`,
	json: `${SHEET}M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1`,
	folder:
		"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
} as const;

function kindOf(name: string): readonly [keyof typeof PATHS, string] {
	const ext = name.slice(name.lastIndexOf(".") + 1);
	if (name === "dockerfile") return ["code", "#2496ED"];
	if (name === "makefile") return ["script", ""];
	if (name === "license") return ["text", ""];
	if (name.endsWith(".gradle.kts")) return ["code", CODE.gradle!];
	if (ext === "kt" || ext === "kts") return ["kotlin", CODE.kt!];
	if (ext === "json" || ext === "jsonc" || ext === "json5") return ["json", "#CBCB41"];
	if (IMAGE.has(ext)) return ["image", "#A074C4"];
	if (Object.hasOwn(TEXT, ext)) return ["text", TEXT[ext]!];
	if (Object.hasOwn(SCRIPT, ext)) return ["script", SCRIPT[ext]!];
	if (Object.hasOwn(CODE, ext)) return ["code", CODE[ext]!];
	return ["file", ""];
}

export function FileIcon({ name, folder }: { readonly name: string; readonly folder?: boolean }) {
	const [kind, color] = folder ? (["folder", ""] as const) : kindOf(name.toLowerCase());
	return (
		<svg
			aria-hidden="true"
			className={styles.fileIcon}
			fill="none"
			stroke={color || "currentColor"}
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2"
			viewBox="0 0 24 24"
		>
			<path d={PATHS[kind]} />
		</svg>
	);
}
