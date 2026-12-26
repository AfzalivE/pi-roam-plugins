// Five-field cron in a time zone: whether an expression is valid, when it runs next, and what it says in words.

type Field = ReadonlySet<number>;
export type Cron = {
	readonly minute: Field;
	readonly hour: Field;
	readonly day: Field;
	readonly month: Field;
	readonly weekday: Field;
	/** Both day fields are restricted: cron runs on either. */
	readonly either: boolean;
};

const BOUNDS = [
	[0, 59],
	[0, 23],
	[1, 31],
	[1, 12],
	[0, 7],
] as const;

/** `text` parsed; `undefined` when it is no cron expression. */
export function parseCron(text: string): Cron | undefined {
	const parts = text.trim().split(/\s+/);
	if (parts.length !== 5) return undefined;
	const fields = parts.map((part, index) => parseField(part, BOUNDS[index]![0], BOUNDS[index]![1]));
	if (fields.some((field) => field === undefined)) return undefined;
	const [minute, hour, day, month, week] = fields as Field[];
	return {
		minute: minute!,
		hour: hour!,
		day: day!,
		month: month!,
		weekday: new Set([...week!].map((value) => value % 7)),
		either: !parts[2]!.startsWith("*") && !parts[4]!.startsWith("*"),
	};
}

function parseField(text: string, min: number, max: number): Field | undefined {
	const values = new Set<number>();
	for (const part of text.split(",")) {
		const match = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
		if (match === null) return undefined;
		const step = match[2] === undefined ? 1 : Number(match[2]);
		const [from, to] = match[1] === "*" ? [min, max] : match[1]!.split("-").map(Number);
		const last = to ?? (match[2] === undefined ? from! : max);
		if (step < 1 || from! < min || last > max || from! > last) return undefined;
		for (let value = from!; value <= last; value += step) values.add(value);
	}
	return values;
}

/** Whether `zone` is a time zone this machine knows. */
export function isZone(zone: string): boolean {
	try {
		new Intl.DateTimeFormat("en", { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}

const DAY_MS = 86_400_000;

/** The first time after `after` that `cron` runs in `zone`; `undefined` when it never does (30 February). */
export function nextRun(cron: Cron, zone: string, after: number): number | undefined {
	const start = localParts(after, zone);
	const minutes = [...cron.minute].sort((a, b) => a - b);
	const hours = [...cron.hour].sort((a, b) => a - b);
	const firstDay = Date.UTC(start.year, start.month - 1, start.day);
	// Four years and a day: every 29 February comes round.
	for (let offset = 0; offset <= 1462; offset++) {
		const date = new Date(firstDay + offset * DAY_MS);
		const day = cron.day.has(date.getUTCDate());
		const weekday = cron.weekday.has(date.getUTCDay());
		if (!cron.month.has(date.getUTCMonth() + 1) || !(cron.either ? day || weekday : day && weekday)) continue;
		for (const hour of hours) {
			for (const minute of minutes) {
				const at = atLocal(date.getTime() + (hour * 60 + minute) * 60_000, zone);
				if (at > after) return at;
			}
		}
	}
	return undefined;
}

/** The instant whose wall clock in `zone` reads `wall` (a UTC time carrying local fields). */
function atLocal(wall: number, zone: string): number {
	const guess = wall - offsetAt(wall, zone);
	return wall - offsetAt(guess, zone);
}

function offsetAt(at: number, zone: string): number {
	const { year, month, day, hour, minute, second } = localParts(at, zone);
	return Date.UTC(year, month - 1, day, hour, minute, second) - Math.floor(at / 1000) * 1000;
}

function localParts(at: number, zone: string) {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: zone,
		hourCycle: "h23",
		year: "numeric",
		month: "numeric",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
		second: "numeric",
	}).formatToParts(at);
	const of = (type: string) => Number(parts.find((part) => part.type === type)!.value);
	return {
		year: of("year"),
		month: of("month"),
		day: of("day"),
		hour: of("hour"),
		minute: of("minute"),
		second: of("second"),
	};
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** `text` in words where it is a daily or weekly time, else the expression itself. */
export function cronWords(text: string): string {
	const match = /^(\d+) (\d+|\*) \* \* (\*|[\d,-]+)$/.exec(text.trim());
	const cron = match === null ? undefined : parseCron(text);
	if (match === null || cron === undefined) return text;
	if (match[2] === "*") return match[3] === "*" ? `Every hour at :${match[1]!.padStart(2, "0")}` : text;
	const hour = Number(match[2]);
	const time = `${hour % 12 === 0 ? 12 : hour % 12}:${match[1]!.padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
	const days = [...cron.weekday].sort((a, b) => a - b);
	if (days.length === 7) return `Every day at ${time}`;
	if (days.join() === "1,2,3,4,5") return `Every weekday at ${time}`;
	return `Every ${days.map((day) => WEEKDAYS[day]).join(", ")} at ${time}`;
}
