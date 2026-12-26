// The pane's Scheduled tasks: each with when it runs next, switched, changed, run now or deleted.
import { Button, Field, IconButton, Input, Stack, Switch, TextArea } from "@earendil-works/elanor-react";
import {
	AddIcon,
	BoltIcon,
	ConfirmSheet,
	DeleteIcon,
	EditIcon,
	ErrorLine,
	Menu,
	MoreHorizIcon,
	SheetFrame,
	useAction,
	useMessages,
	usePopup,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Schedule } from "./contract.ts";
import { cronWords } from "./cron.ts";
import { messages } from "./messages.ts";
import type { ProjectModel } from "./model.ts";
import styles from "./projects.module.css";

export function SchedulesTab({
	model,
	onAsk,
}: {
	readonly model: ProjectModel;
	readonly onAsk: (text: string) => void;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const { schedules } = model.hub.data;
	return (
		<div className={styles.tab} data-projects-schedules="">
			<div className={styles.toolbar}>
				<span className={styles.grow} />
				{model.hub.can.steer === undefined ? null : (
					<Button density="compact" hierarchy="tertiary" iconStart={<AddIcon />} onClick={() => sheet.open("new")}>
						{t("newSchedule")}
					</Button>
				)}
			</div>
			<div className={styles.scroll}>
				{schedules.length === 0 ? (
					<div className={styles.empty}>
						<p>{t("noSchedules")}</p>
						<Button hierarchy="secondary" onClick={() => onAsk(t("askSchedule"))}>
							{t("askPi")}
						</Button>
					</div>
				) : null}
				{schedules.map((schedule) => (
					<ScheduleRow key={schedule.id} model={model} schedule={schedule} />
				))}
			</div>
			{sheet.isOpen("new") ? <ScheduleSheet model={model} onClose={sheet.close} /> : null}
		</div>
	);
}

export function ScheduleRow({ schedule, model }: { readonly schedule: Schedule; readonly model: ProjectModel }) {
	const { t, locale } = useMessages(messages);
	const popup = usePopup();
	const sheet = useSheet();
	const action = useAction(model.hub);
	const steer = model.hub.can.steer;
	const next = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: schedule.zone });
	return (
		<div className={styles.schedule} data-projects-schedule={schedule.id}>
			<div className={styles.grow}>
				<strong>{schedule.name}</strong>
				<p className={styles.muted}>
					{cronWords(schedule.cron)} · {schedule.on ? t("nextRun", next.format(schedule.nextAt)) : t("off")}
				</p>
				<ErrorLine text={action.error} />
			</div>
			{steer === undefined ? null : (
				<>
					<Switch.Root
						aria-label={schedule.name}
						checked={schedule.on}
						onCheckedChange={(on) =>
							void action.overlap((ctx) => steer.changeSchedule({ schedule: schedule.id, on }, ctx))
						}
					>
						<Switch.Thumb />
					</Switch.Root>
					<Menu.Root popup={popup}>
						<Menu.Trigger
							render={
								<IconButton aria-label={t("threadMenu", schedule.name)} density="compact" hierarchy="tertiary">
									<MoreHorizIcon />
								</IconButton>
							}
						/>
						<Menu.Portal>
							<Menu.Positioner align="end" sideOffset={4}>
								<Menu.Popup>
									<Menu.Item
										disabled={model.settings.paused}
										icon={<BoltIcon />}
										onClick={() =>
											void action.run((ctx) => steer.runSchedule({ schedule: schedule.id }, ctx))
										}
									>
										{t("runNow")}
									</Menu.Item>
									<Menu.Item icon={<EditIcon />} onClick={() => sheet.open("edit")}>
										{t("edit")}
									</Menu.Item>
									<Menu.Item icon={<DeleteIcon />} onClick={() => sheet.open("delete")}>
										{t("deleteThing")}
									</Menu.Item>
								</Menu.Popup>
							</Menu.Positioner>
						</Menu.Portal>
					</Menu.Root>
				</>
			)}
			{sheet.isOpen("edit") ? <ScheduleSheet model={model} onClose={sheet.close} schedule={schedule} /> : null}
			{sheet.isOpen("delete") ? (
				<ConfirmSheet
					act={t("deleteThing")}
					onClose={sheet.close}
					onConfirm={(ctx) => steer!.removeSchedule({ schedule: schedule.id }, ctx)}
					text={t("deleteScheduleText")}
					title={t("deleteTitle", schedule.name)}
				/>
			) : null}
		</div>
	);
}

const DAYS = [1, 2, 3, 4, 5, 6, 0];

/** A schedule's name, task and time: days and an hour, or cron for anything else. */
function ScheduleSheet({
	model,
	schedule,
	onClose,
}: {
	readonly model: ProjectModel;
	readonly schedule?: Schedule;
	readonly onClose: () => void;
}) {
	const { t, locale } = useMessages(messages);
	const action = useAction(model.hub);
	const start = simpleOf(schedule?.cron ?? "0 9 * * 1");
	const [name, setName] = useState(schedule?.name ?? "");
	const [task, setTask] = useState(schedule?.task ?? "");
	const [days, setDays] = useState<readonly number[]>(start?.days ?? []);
	const [time, setTime] = useState(start?.time ?? "09:00");
	const [cron, setCron] = useState(start === undefined ? schedule!.cron : undefined);
	const [zone, setZone] = useState(schedule?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
	const [hour, minute] = time.split(":").map(Number);
	const said = cron ?? `${minute} ${hour} * * ${days.length === 7 ? "*" : [...days].sort().join(",")}`;
	const ready = name.trim() !== "" && task.trim() !== "" && (cron !== undefined || (days.length > 0 && time !== ""));
	const day = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
	const save = async () => {
		const draft = { name: name.trim(), task: task.trim(), cron: said, zone: zone.trim() };
		const steer = model.hub.can.steer!;
		const result = await action.run<unknown>((ctx) =>
			schedule === undefined
				? steer.addSchedule(draft, ctx)
				: steer.changeSchedule({ schedule: schedule.id, ...draft }, ctx),
		);
		if (result.kind === "done") onClose();
	};
	return (
		<SheetFrame onClose={onClose} title={t(schedule === undefined ? "newSchedule" : "edit")}>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					if (ready) void save();
				}}
			>
				<Stack align="stretch" gap="medium">
					<Field.Root className={styles.field}>
						<Field.Label>{t("name")}</Field.Label>
						<Input maxLength={200} onValueChange={setName} value={name} />
					</Field.Root>
					<Field.Root className={styles.field}>
						<Field.Label>{t("scheduleTask")}</Field.Label>
						<TextArea onChange={(event) => setTask(event.currentTarget.value)} rows={4} value={task} />
					</Field.Root>
					{cron === undefined ? (
						<div className={styles.when}>
							{DAYS.map((one) => (
								<Button
									aria-pressed={days.includes(one)}
									density="compact"
									hierarchy={days.includes(one) ? "primary" : "secondary"}
									key={one}
									onClick={() =>
										setDays(days.includes(one) ? days.filter((other) => other !== one) : [...days, one])
									}
								>
									{day.format(Date.UTC(2026, 0, 4 + one))}
								</Button>
							))}
							<input
								aria-label={t("time")}
								className={styles.timeInput}
								onChange={(event) => setTime(event.currentTarget.value)}
								type="time"
								value={time}
							/>
							<Button density="compact" hierarchy="tertiary" onClick={() => setCron(said)}>
								{t("asCron")}
							</Button>
						</div>
					) : (
						<Field.Root className={styles.field}>
							<Field.Label>{t("cron")}</Field.Label>
							<Input onValueChange={setCron} value={cron} />
						</Field.Root>
					)}
					<Field.Root className={styles.field}>
						<Field.Label>{t("zone")}</Field.Label>
						<Input onValueChange={setZone} value={zone} />
					</Field.Root>
					<p className={styles.muted}>{cronWords(said)}</p>
					<ErrorLine text={action.error} />
					<div className={styles.actions}>
						<Button hierarchy="secondary" onClick={onClose}>
							{t("cancel")}
						</Button>
						<Button disabled={!ready} pending={action.pending} type="submit">
							{t("save")}
						</Button>
					</div>
				</Stack>
			</form>
		</SheetFrame>
	);
}

/** `cron` as days and a time; `undefined` when it says more. */
function simpleOf(cron: string): { readonly days: readonly number[]; readonly time: string } | undefined {
	const match = /^(\d{1,2}) (\d{1,2}) \* \* (\*|[0-6](?:,[0-6])*|1-5)$/.exec(cron);
	if (match === null) return undefined;
	const days =
		match[3] === "*"
			? [0, 1, 2, 3, 4, 5, 6]
			: match[3] === "1-5"
				? [1, 2, 3, 4, 5]
				: match[3]!.split(",").map(Number);
	return { days, time: `${match[2]!.padStart(2, "0")}:${match[1]!.padStart(2, "0")}` };
}
