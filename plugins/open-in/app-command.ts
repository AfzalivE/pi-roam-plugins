/** The command that opens a folder in the installed app `name`. */
export function appCommand(name: string): string {
	return `open -a ${/^[\w.-]+$/.test(name) ? name : `"${name.replace(/(["\\$`])/g, "\\$1")}"`}`;
}

/** The app or path an `open -a` command names. */
export function openTarget(command: string): string | undefined {
	const found = /^open\s+-a\s+(?:"((?:[^"\\]|\\.)+)"|'([^']+)'|(\S+))/.exec(command);
	return found?.[1]?.replace(/\\(.)/g, "$1") ?? found?.[2] ?? found?.[3];
}
