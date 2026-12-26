// A session's conversation in a project: the coordinator's in the middle, a thread's in the pane. Paused, the banner
// stands where the composer was.
import { Button } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { ErrorLine, useHeld } from "@earendil-works/pi-roam/v1/web";
import {
	AttachDrop,
	type Quote,
	SessionComposer,
	type SessionComposerHandle,
	Transcript,
	TranscriptDock,
	useMarkRead,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, type RefObject, useCallback } from "react";
import styles from "./projects.module.css";

const NO_READ = [] as const;

export function Chat({
	session,
	main,
	composer,
	placement,
	start,
	above,
	paused,
}: {
	readonly session: SessionId;
	readonly main: ConversationKey;
	readonly composer: RefObject<SessionComposerHandle | null>;
	readonly placement: "main" | "side";
	/** Shown in place of a conversation nothing was said in yet. */
	readonly start?: ReactNode;
	/** Shown above the composer. */
	readonly above?: ReactNode;
	/** Stands in for the composer. */
	readonly paused?: ReactNode;
}) {
	const feed = useHeld(AgentConversation, { session, conversation: main }, NO_READ);
	const writes = feed.kind === "ready" && feed.held.can.send !== undefined;
	const { onShown, error } = useMarkRead(session);
	const quote = useCallback((quoted: Quote) => composer.current?.quote(quoted), [composer]);
	const pickModel = useCallback(() => composer.current?.pickModel(), [composer]);
	return (
		<AttachDrop to={composer}>
			<div className={styles.chat} data-projects-chat={placement}>
				{error === undefined ? null : <ErrorLine text={error} />}
				{start}
				<Transcript
					conversation={main}
					onPickModel={writes ? pickModel : undefined}
					onQuote={writes ? quote : undefined}
					onShown={onShown}
					revealPlacement={placement}
					session={session}
				/>
				<TranscriptDock>
					{above}
					{paused ??
						(writes ? <SessionComposer conversation={main} key={main} ref={composer} session={session} /> : null)}
				</TranscriptDock>
			</div>
		</AttachDrop>
	);
}

/** A line with one act, standing where a composer would. */
export function Banner({
	title,
	text,
	act,
	pending,
	onAct,
}: {
	readonly title: string;
	readonly text: string;
	readonly act: string;
	readonly pending: boolean;
	readonly onAct: (() => void) | undefined;
}) {
	return (
		<output className={styles.banner}>
			<span>
				<strong>{title}</strong> {text}
			</span>
			{onAct === undefined ? null : (
				<Button onClick={onAct} pending={pending}>
					{act}
				</Button>
			)}
		</output>
	);
}
