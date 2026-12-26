// The title bar's PRs button: the pull requests of the shown session's branch stack, loaded as the branch changes.
import { Button } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { ErrorLine, Menu, useHeld, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useMemo, useState } from "react";
import { locationKey, useShownSession } from "../shared/shown-session.ts";
import { useAsked } from "../shared/use-asked.ts";
import { BranchPrs, type PullRequest } from "./contract.ts";
import { messages } from "./messages.ts";
import { branchPrsPlugin } from "./plugin.ts";
import styles from "./prs.module.css";

/** How often the branch is read, and the pull requests of an unchanged one. */
const BRANCH_MS = 10_000;
const STACK_MS = 180_000;

const NO_READ = [] as const;

/** The page hold: the button while a session shows. */
export function PrsButton() {
	const session = useShownSession();
	return session === undefined ? null : <SessionPrs key={session} session={session} />;
}

function SessionPrs({ session }: { readonly session: SessionId }) {
	const where = useConversationLocation(session, undefined);
	if (where.kind !== "ready" || where.chosen === null) return null;
	return <FolderPrs at={where.chosen} key={locationKey(where.chosen)} session={session} />;
}

/** Counts up every `ms` while the page is visible. */
function useTicks(ms: number): number {
	const [ticks, setTicks] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => {
			if (!document.hidden) setTicks((count) => count + 1);
		}, ms);
		return () => clearInterval(timer);
	}, [ms]);
	return ticks;
}

function FolderPrs({ session, at }: { readonly session: SessionId; readonly at: Location }) {
	const { t } = useMessages(messages);
	const hold = useHeld(BranchPrs, { session }, NO_READ);
	const prs = hold.kind === "ready" ? hold.held.plain : undefined;
	const branchTicks = useTicks(BRANCH_MS);
	const stackTicks = useTicks(STACK_MS);
	const [opens, setOpens] = useState(0);
	const read = useAsked(prs && `${branchTicks}`, (ctx) => prs!.branch({ at }, ctx));
	const branch = read.kind === "ready" ? read.value : null;
	const asked = useAsked(branch === null ? undefined : `${branch}\n${stackTicks}\n${opens}`, async (ctx) => ({
		branch,
		list: await prs!.stack({ at, branch: branch! }, ctx),
	}));
	const opened = usePopup();
	// Opening the list reads it again; the spread keeps the popup's link to its overlay.
	const popup = useMemo<typeof opened>(
		() => ({
			...opened,
			onOpenChange: (next, details) => {
				if (next) setOpens((count) => count + 1);
				opened.onOpenChange(next, details);
			},
		}),
		[opened],
	);
	if (branch === null) return null;
	const error = asked.kind === "failed" ? asked.error : undefined;
	const list = asked.kind === "ready" && asked.value.branch === branch ? asked.value.list : undefined;
	const loading = error === undefined && list === undefined;
	if (list?.length === 0) return null;
	return (
		<TitleBarItem id={branchPrsPlugin.id("button")}>
			<Menu.Root popup={popup}>
				<Menu.Trigger
					data-branch-prs=""
					disabled={loading}
					render={<Button hierarchy="tertiary" iconStart={<PullRequestIcon />} pending={loading} />}
				>
					{list === undefined ? t("prs") : t("count", list.length)}
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={4}>
						<Menu.Popup className={styles.popup} data-branch-prs-list="">
							<Menu.Group>
								<Menu.GroupLabel>{t("title")}</Menu.GroupLabel>
								{error === undefined ? null : (
									<div className={styles.error}>
										<ErrorLine text={error} />
									</div>
								)}
								{list?.map((pull) => (
									<PullItem key={pull.number} pull={pull} />
								))}
							</Menu.Group>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
		</TitleBarItem>
	);
}

function PullItem({ pull }: { readonly pull: PullRequest }) {
	return (
		<Menu.LinkItem
			aria-current={pull.current ? "true" : undefined}
			className={pull.current ? styles.current : undefined}
			closeOnClick
			href={pull.url}
			icon={<PullRequestIcon state={pull.state} />}
			rel="noopener noreferrer"
			target="_blank"
			title={pull.title}
		>
			<span className={styles.number}>#{pull.number}</span>
			<span className={styles.title}>{pull.title}</span>
		</Menu.LinkItem>
	);
}

/** Lucide's git-pull-request, in the state's colour. */
function PullRequestIcon({ state }: { readonly state?: PullRequest["state"] }) {
	return (
		<svg
			aria-hidden="true"
			className={state === undefined ? undefined : styles.icon}
			data-state={state}
			fill="none"
			height="16"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2"
			viewBox="0 0 24 24"
			width="16"
		>
			<circle cx="18" cy="18" r="3" />
			<circle cx="6" cy="6" r="3" />
			<path d="M13 6h3a2 2 0 0 1 2 2v7" />
			<line x1="6" x2="6" y1="9" y2="21" />
		</svg>
	);
}
