// The pane's Custom view: one thing the project's sessions made (a widget, a document, a board), pinned here.
import { Button } from "@earendil-works/elanor-react";
import type { ThingId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	HostedView,
	SheetFrame,
	useAction,
	useKindIcon,
	useMessages,
	useSelection,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { messages } from "./messages.ts";
import type { ProjectModel } from "./model.ts";
import { ProjectThings } from "./own.ts";
import styles from "./projects.module.css";

export function ViewTab({ model, onAsk }: { readonly model: ProjectModel; readonly onAsk: (text: string) => void }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const action = useAction(model.hub);
	const edit = model.hub.can.edit;
	const { view } = model.settings;
	const [piece, setPiece] = useState<readonly string[]>([]);
	const things = useSelection(ProjectThings, { workspace: model.project });
	const shown = things.kind === "ready" ? things.rows.find((row) => row.row === view) : undefined;
	return (
		<div className={styles.tab} data-projects-view="">
			<ErrorLine text={action.error ?? (things.kind === "failed" ? things.error : undefined)} />
			{shown === undefined ? (
				<div className={styles.empty}>
					<strong>{t("noView")}</strong>
					<p>{t("noViewText")}</p>
					<div className={styles.actionsStart}>
						{edit === undefined ? null : (
							<Button hierarchy="secondary" onClick={() => sheet.open("pick")}>
								{t("pinView")}
							</Button>
						)}
						<Button hierarchy="secondary" onClick={() => onAsk(t("askView"))}>
							{t("askPi")}
						</Button>
					</div>
				</div>
			) : (
				<>
					<div className={styles.toolbar}>
						<strong className={styles.grow}>{shown.name}</strong>
						{edit === undefined ? null : (
							<>
								<Button density="compact" hierarchy="tertiary" onClick={() => sheet.open("pick")}>
									{t("change")}
								</Button>
								<Button
									density="compact"
									hierarchy="tertiary"
									onClick={() => void action.run((ctx) => edit.set({ view: "" }, ctx))}
								>
									{t("unpin")}
								</Button>
							</>
						)}
					</div>
					<div className={styles.hosted}>
						<HostedView
							onPiece={(next) => setPiece(next)}
							piece={piece}
							target={{ kind: "thing", workspace: shown.parent, thing: shown.row as ThingId }}
						/>
					</div>
				</>
			)}
			{sheet.isOpen("pick") ? (
				<SheetFrame onClose={sheet.close} title={t("pinView")}>
					{things.kind === "ready" && things.rows.length > 0 ? (
						things.rows.map((row) => (
							<ThingChoice
								key={row.row}
								kind={row.kind}
								name={row.name}
								onPick={async () => {
									const result = await action.run((ctx) => edit!.set({ view: row.row }, ctx));
									if (result.kind === "done") sheet.close();
								}}
							/>
						))
					) : (
						<p className={styles.empty}>{t("nothingToPin")}</p>
					)}
				</SheetFrame>
			) : null}
		</div>
	);
}

function ThingChoice({
	kind,
	name,
	onPick,
}: {
	readonly kind: Parameters<ReturnType<typeof useKindIcon>>[0];
	readonly name: string;
	readonly onPick: () => void;
}) {
	const Icon = useKindIcon()(kind);
	return (
		<Button className={styles.choice} hierarchy="tertiary" iconStart={<Icon />} onClick={onPick}>
			{name}
		</Button>
	);
}
