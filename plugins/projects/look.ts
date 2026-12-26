// A project's icon and color: the choices, and the pair picked from a new project's name.

/** The icons by id, each with the words that find it. Drawn by `icon.tsx`. */
export const ICONS = {
	project: "stack projects",
	folder: "files",
	code: "app software refactor library",
	terminal: "cli shell command",
	database: "data sql storage",
	shapes: "lab test experiment prototype science",
	wrench: "tool fix repair maintenance bug bugs crash",
	chart: "metrics performance latency analytics report",
	users: "people team onboarding customers",
	book: "docs documentation reading guide course study learning",
	note: "notes writing blog",
	idea: "design brainstorm lightbulb",
	draw: "theme brand art style palette",
	home: "house family",
	history: "time clock",
	calendar: "schedule event plan trip",
	globe: "web site internet translation travel map",
	cloud: "infra server hosting deploy",
	key: "auth login access",
	lock: "security privacy",
	image: "photo picture graphic camera media video",
	chat: "message support feedback",
	bolt: "fast energy automation",
	memory: "chip hardware firmware device",
	eye: "review watch monitor",
	inbox: "mail email newsletter",
	desktop: "mac computer windows",
	keyboard: "input shortcuts",
	robot: "agent ai bot model",
	brain: "research thinking",
	apps: "ios android mobile phone",
	checklist: "tasks todo migration audit",
	vote: "poll survey decision",
	branch: "git release merge",
	link: "links bookmark",
	policy: "legal compliance",
	download: "import export",
	network: "lan router relay",
	steps: "process workflow",
	launch: "goal milestone okr",
} as const;
export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export const COLORS = ["none", "gray", "red", "orange", "brown", "green", "teal", "blue", "purple", "pink"] as const;
export type ColorName = (typeof COLORS)[number];

/** The icon and color of a project named `name`: the icon its words name, and a color that stays the same for it. */
export function lookOf(name: string): { readonly icon: IconName; readonly color: ColorName } {
	const words = name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
	const icon = ICON_NAMES.find((id) => {
		const known = `${id} ${ICONS[id]}`.split(" ");
		return words.some((word) => known.includes(word) || (word.endsWith("s") && known.includes(word.slice(0, -1))));
	});
	let hash = 0;
	for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
	return { icon: icon ?? "project", color: COLORS[2 + (hash % (COLORS.length - 2))]! };
}

/** `text` as a piece of a branch or folder name. */
export function slugOf(text: string): string {
	const slug = text
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 48)
		.replace(/-+$/, "");
	return slug || "thread";
}
