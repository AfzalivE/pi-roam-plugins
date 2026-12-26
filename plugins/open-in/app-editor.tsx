// Customize apps: the list, and a form that adds, edits or deletes one, suggesting installed apps while adding.
import { Button, Stack } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import {
	ActionRow,
	AddIcon,
	ArrowBackIcon,
	ChoiceRow,
	DeleteIcon,
	ErrorLine,
	FolderOpenIcon,
	type Held,
	InputRow,
	RowHeading,
	RowList,
	RowSheet,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useMemo, useState } from "react";
import { useAsked } from "../shared/use-asked.ts";
import { appCommand } from "./app-command.ts";
import { AppIcon } from "./app-icon.tsx";
import type { App, Listed, OpenIn } from "./contract.ts";
import { messages } from "./messages.ts";

/** The most suggestions listed. */
const SUGGESTED = 8;

type Props = {
	readonly at: Location;
	readonly openIn: Held<typeof OpenIn>["plain"];
	readonly file: Extract<Static<typeof Listed>, { readonly kind: "apps" }>;
	readonly iconOf: (app: App) => string | null | undefined;
	/** The list was written, or refused as changed: read it again. */
	readonly onChanged: () => void;
	readonly onClose: () => void;
};

export function Editor(props: Props) {
	const { at, file, iconOf, onChanged, onClose, openIn } = props;
	const { t } = useMessages(messages);
	const action = useAction();
	// The app in the form, by its place in the list; `file.apps.length`: a new one; `undefined`: the list shows.
	const [editing, setEditing] = useState<number>();
	const store = async (apps: App[]) => {
		const saved = await action.run((ctx) => openIn.save({ at, apps, version: file.version }, ctx));
		onChanged();
		if (saved.kind === "done") setEditing(undefined);
	};
	const app = editing === undefined ? undefined : file.apps[editing];
	const title = editing === undefined ? t("apps") : app === undefined ? t("addTitle") : t("editTitle", app.name);
	return (
		<RowSheet
			Icon={FolderOpenIcon}
			data={{ "data-open-in-editor": "" }}
			line={t("about")}
			onClose={onClose}
			title={title}
		>
			{() => (
				<Stack align="stretch" gap="medium">
					{editing === undefined ? (
						<RowList>
							{file.apps.map((each, index) => (
								<ChoiceRow
									Icon={undefined}
									description={<span style={{ overflowWrap: "anywhere" }}>{each.command}</span>}
									end={<AppIcon src={iconOf(each)} />}
									key={each.name}
									name={each.name}
									onChoose={() => setEditing(index)}
								/>
							))}
							<ActionRow Icon={AddIcon} label={t("add")} onChoose={() => setEditing(file.apps.length)} />
						</RowList>
					) : (
						<AppForm
							{...props}
							app={app}
							key={editing}
							onBack={() => setEditing(undefined)}
							onDelete={() => store(file.apps.filter((_, index) => index !== editing))}
							onSave={(next) => store([...file.apps.slice(0, editing), next, ...file.apps.slice(editing + 1)])}
							pending={action.pending}
						/>
					)}
					<ErrorLine text={action.error ?? (file.problem || undefined)} />
				</Stack>
			)}
		</RowSheet>
	);
}

function AppForm({
	app,
	at,
	openIn,
	pending,
	onBack,
	onDelete,
	onSave,
}: Props & {
	readonly app: App | undefined;
	readonly pending: boolean;
	readonly onBack: () => void;
	readonly onDelete: () => void;
	readonly onSave: (app: App) => void;
}) {
	const { t } = useMessages(messages);
	const [name, setName] = useState(app?.name ?? "");
	const [command, setCommand] = useState(app?.command ?? "");
	const [icon, setIcon] = useState(app?.icon ?? "");
	const [incomplete, setIncomplete] = useState(false);
	const installed = useAsked(app === undefined ? "installed" : undefined, (ctx) => openIn.installed({ at }, ctx));
	const names = installed.kind === "ready" ? installed.value : undefined;
	const suggested = useMemo(() => {
		const typed = name.trim().toLowerCase();
		if (typed === "") return [];
		return (names ?? []).filter((each) => each.toLowerCase().includes(typed)).slice(0, SUGGESTED);
	}, [names, name]);
	const icons = useAsked(suggested.length === 0 ? undefined : suggested.join("\n"), async (ctx) => {
		const apps = suggested.map((each) => ({ name: each, command: appCommand(each) }));
		const found = await openIn.icons({ at, apps }, ctx);
		return new Map(suggested.map((each, index) => [each, found[index]]));
	});
	const save = () => {
		const next = { name: name.trim(), command: command.trim(), ...(icon.trim() ? { icon: icon.trim() } : {}) };
		if (next.name === "" || next.command === "") setIncomplete(true);
		else onSave(next);
	};
	return (
		<>
			<RowList>
				<InputRow autoFocus label={t("name")} onChange={setName} onSubmit={save} value={name} />
				<InputRow
					label={t("command")}
					onChange={setCommand}
					onSubmit={save}
					placeholder={t("commandHint")}
					value={command}
				/>
				<InputRow label={t("icon")} onChange={setIcon} onSubmit={save} placeholder={t("iconHint")} value={icon} />
			</RowList>
			{suggested.length === 0 ? null : (
				<div data-open-in-suggested="">
					<RowHeading>{t("installed")}</RowHeading>
					<RowList>
						{suggested.map((each) => (
							<ChoiceRow
								Icon={undefined}
								description={appCommand(each)}
								end={<AppIcon src={icons.kind === "ready" ? icons.value.get(each) : undefined} />}
								key={each}
								name={each}
								onChoose={() => {
									setName(each);
									setCommand(appCommand(each));
								}}
							/>
						))}
					</RowList>
				</div>
			)}
			<ErrorLine text={incomplete ? t("incomplete") : undefined} />
			<Button onClick={save} pending={pending}>
				{t("save")}
			</Button>
			<RowList>
				<ActionRow Icon={ArrowBackIcon} label={t("back")} onChoose={onBack} plain />
				{app === undefined ? null : (
					<ActionRow Icon={DeleteIcon} danger disabled={pending} label={t("remove")} onChoose={onDelete} />
				)}
			</RowList>
		</>
	);
}
