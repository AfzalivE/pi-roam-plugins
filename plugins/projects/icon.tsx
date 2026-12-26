// A project's icon in its color, and the picker for both.
import { Button, IconButton, Search } from "@earendil-works/elanor-react";
import {
	AppsIcon,
	AutoAwesomeIcon,
	BoltIcon,
	BuildIcon,
	CalendarMonthIcon,
	CallSplitIcon,
	ChatBubbleIcon,
	CloudIcon,
	CodeIcon,
	ComputerIcon,
	DataObjectIcon,
	DescriptionIcon,
	DownloadIcon,
	DrawIcon,
	FolderIcon,
	GroupIcon,
	HistoryIcon,
	HomeIcon,
	HowToVoteIcon,
	ImageIcon,
	InboxIcon,
	KeyboardIcon,
	KeyIcon,
	LanIcon,
	LayersIcon,
	LinkIcon,
	LockIcon,
	MemoryIcon,
	MenuBookIcon,
	MonitoringIcon,
	NeurologyIcon,
	PolicyIcon,
	Popover,
	PublicIcon,
	ShapesIcon,
	SmartToyIcon,
	StepsIcon,
	TaskAltIcon,
	TerminalIcon,
	TitleIcon,
	useMessages,
	usePopup,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, useState } from "react";
import { COLORS, type ColorName, ICON_NAMES, ICONS, type IconName } from "./look.ts";
import { messages } from "./messages.ts";
import styles from "./projects.module.css";

const DRAWN: Record<IconName, ComponentType> = {
	project: LayersIcon,
	folder: FolderIcon,
	code: CodeIcon,
	terminal: TerminalIcon,
	database: DataObjectIcon,
	shapes: ShapesIcon,
	wrench: BuildIcon,
	chart: MonitoringIcon,
	users: GroupIcon,
	book: MenuBookIcon,
	note: DescriptionIcon,
	idea: AutoAwesomeIcon,
	draw: DrawIcon,
	home: HomeIcon,
	history: HistoryIcon,
	calendar: CalendarMonthIcon,
	globe: PublicIcon,
	cloud: CloudIcon,
	key: KeyIcon,
	lock: LockIcon,
	image: ImageIcon,
	chat: ChatBubbleIcon,
	bolt: BoltIcon,
	memory: MemoryIcon,
	eye: VisibilityIcon,
	inbox: InboxIcon,
	desktop: ComputerIcon,
	keyboard: KeyboardIcon,
	robot: SmartToyIcon,
	brain: NeurologyIcon,
	apps: AppsIcon,
	checklist: TaskAltIcon,
	vote: HowToVoteIcon,
	branch: CallSplitIcon,
	link: LinkIcon,
	policy: PolicyIcon,
	download: DownloadIcon,
	network: LanIcon,
	steps: StepsIcon,
	launch: TitleIcon,
};

/** The project's icon: alone, or on a tile of its color. */
export function ProjectIcon({
	icon,
	color,
	tile,
}: {
	readonly icon: IconName;
	readonly color: ColorName;
	readonly tile?: boolean;
}) {
	const Icon = DRAWN[icon];
	return (
		<span aria-hidden="true" className={tile ? styles.iconTile : styles.icon} data-color={color}>
			<Icon />
		</span>
	);
}

/** Picks an icon and a color; `onPick` for each press. */
export function IconPicker({
	icon,
	color,
	disabled,
	onPick,
}: {
	readonly icon: IconName;
	readonly color: ColorName;
	readonly disabled?: boolean;
	readonly onPick: (look: { readonly icon: IconName; readonly color: ColorName }) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const [query, setQuery] = useState("");
	const wanted = query.trim().toLowerCase();
	const found = ICON_NAMES.filter((id) => `${id} ${ICONS[id]}`.includes(wanted));
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				aria-label={t("pickIcon")}
				className={styles.iconButton}
				disabled={disabled}
				render={<button type="button" />}
			>
				<ProjectIcon color={color} icon={icon} tile />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" sideOffset={4}>
					<Popover.Popup className={styles.iconPopup}>
						<Search
							aria-label={t("searchIcons")}
							density="compact"
							onChange={(event) => setQuery(event.currentTarget.value)}
							placeholder={t("searchIcons")}
							value={query}
						/>
						<div className={styles.iconGrid}>
							{found.map((id) => {
								const Icon = DRAWN[id];
								return (
									<IconButton
										aria-label={id}
										aria-pressed={id === icon}
										density="compact"
										hierarchy={id === icon ? "secondary" : "tertiary"}
										key={id}
										onClick={() => onPick({ icon: id, color })}
									>
										<Icon />
									</IconButton>
								);
							})}
						</div>
						<div className={styles.colors}>
							{COLORS.map((name) => (
								<button
									aria-label={name}
									aria-pressed={name === color}
									className={styles.color}
									data-color={name}
									key={name}
									onClick={() => onPick({ icon, color: name })}
									type="button"
								/>
							))}
						</div>
						<Button hierarchy="tertiary" onClick={() => onPick({ icon: "project", color: "none" })}>
							{t("resetIcon")}
						</Button>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
