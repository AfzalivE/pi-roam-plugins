// The commit box under the uncommitted changes: one line and Commit all.
import { Button } from "@earendil-works/elanor-react";
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Repo } from "./base-picker.tsx";
import { messages } from "./messages.ts";
import styles from "./review.module.css";

export function CommitBox({
	repo,
	at,
	seen,
	clean,
	onDone,
}: {
	/** There is nothing to commit. */
	readonly clean: boolean;
	readonly repo: Repo;
	readonly at: LocationInput;
	readonly seen: string;
	/** Committed, or refused: read the repository again. */
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [message, setMessage] = useState("");
	const ready = message.trim() !== "" && !clean && !action.pending;
	const commit = async () => {
		if (!ready) return;
		const result = await action.run((ctx) => repo.commit({ at, message: message.trim(), seen }, ctx));
		if (result.kind === "done") setMessage("");
		onDone();
	};
	return (
		<form
			className={styles.commit}
			data-review-commit=""
			onSubmit={(event) => {
				event.preventDefault();
				void commit();
			}}
		>
			<div className={styles.commitLine}>
				<input
					aria-label={t("commitMessage")}
					className={styles.commitInput}
					disabled={action.pending}
					onChange={(event) => setMessage(event.target.value)}
					placeholder={t("commitMessage")}
					value={message}
				/>
				<Button density="compact" disabled={!ready} pending={action.pending} type="submit">
					{t("commitAll")}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</form>
	);
}
