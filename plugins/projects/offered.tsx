// The models a project's agents may use, and the picker over them: a failure says so and can be tried again, where the
// base's picker alone would show its loading look for good.
import { Button } from "@earendil-works/elanor-react";
import { until, type WorkspaceId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { type ProviderRows, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { ErrorLine, useAction, useHost, useMessages } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useState } from "react";
import { messages } from "./messages.ts";
import styles from "./projects.module.css";

/** Models are in within a moment; past this the page says it still waits (Pi retries a passing failure by itself). */
const SLOW_MS = 10_000;

export type Offered = {
	/** None while they load, and where they can't be had. */
	readonly rows: readonly ProviderRows[] | undefined;
	/** Why there are none, in the reader's words. */
	readonly problem: string | undefined;
	/** Asks for them again; none where that can't help: a refusal lifts by itself. */
	readonly retry: (() => void) | undefined;
};

/** The models new sessions in `workspace` may use. Its id, never `PI_WORKSPACE`: only a list of places reads that. */
export function useOffered(workspace: WorkspaceId): Offered {
	const { t } = useMessages(messages);
	const host = useHost();
	const hold = useSessionModels(workspace, "new");
	const action = useAction();
	const loading = hold.kind === "loading";
	const [slow, setSlow] = useState(false);
	useEffect(() => {
		if (!loading) return;
		const timer = setTimeout(() => setSlow(true), SLOW_MS);
		return () => {
			clearTimeout(timer);
			setSlow(false);
		};
	}, [loading]);
	const retry = () =>
		void action.run(async (ctx) => {
			// The page's own hold follows the same object, so it shows what comes of this. Only a settled failure takes a
			// retry: one asked while this reference still loads does nothing.
			const models = host.hold(SessionModels, { workspace, agents: "new" }, ctx);
			try {
				await until(
					models.state,
					({ kind }) => kind !== "loading",
					withAbortSignal(AbortSignal.timeout(SLOW_MS), ctx),
				);
				models.retry();
			} finally {
				models.release();
			}
		});
	switch (hold.kind) {
		case "ready":
			return { rows: hold.rows, problem: undefined, retry: undefined };
		case "failed":
			return { rows: undefined, problem: t("modelsFailed", hold.error), retry };
		case "unavailable":
			return { rows: undefined, problem: hold.why, retry: undefined };
		case "loading":
			return { rows: undefined, problem: slow ? t("modelsSlow") : undefined, retry: slow ? retry : undefined };
	}
}

/** Picks a model; without the models, the choice as it stands. */
export function ProjectModelPicker({
	offered,
	value,
	...picker
}: {
	readonly offered: Offered;
	readonly value: ModelChoice | null;
	readonly onChange?: (choice: ModelChoice) => void;
	readonly onNone?: () => void;
	readonly addProvidersAt?: WorkspaceId;
}) {
	const { t } = useMessages(messages);
	if (offered.problem !== undefined)
		return <span data-projects-model="">{value === null ? t("defaultModel") : value.model}</span>;
	return <ModelPicker {...picker} models={offered.rows} value={value} />;
}

/** Why the models can't be shown, and Try again. */
export function ModelsProblem({ offered }: { readonly offered: Offered }) {
	const { t } = useMessages(messages);
	if (offered.problem === undefined) return null;
	return (
		<div className={styles.modelsProblem} data-projects-models-problem="">
			<ErrorLine text={offered.problem} />
			{offered.retry === undefined ? null : (
				<Button density="compact" hierarchy="secondary" onClick={offered.retry}>
					{t("tryAgain")}
				</Button>
			)}
		</div>
	);
}
