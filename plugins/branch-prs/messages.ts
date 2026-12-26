import { branchPrsPlugin } from "./plugin.ts";

export const messages = branchPrsPlugin.messages({
	en: {
		prs: "PRs",
		count: (count: number) => `PRs ${count}`,
		title: "Pull requests",
		noUse: "You need Use on this machine to list its pull requests.",
		unreachable: "This machine can't be reached.",
		failed: (words: string) => words,
	},
});
