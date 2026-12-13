import { Link } from "@tanstack/react-router";
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
	type BroadcastAudioDevices,
	BroadcastMicRow,
	BroadcastPrimaryButton,
} from "@/components/broadcast-control-bar";
import {
	type BroadcastDisplayState,
	BroadcastStatusLcd,
} from "@/components/broadcast-status-pip";
import { EditableHeader } from "@/components/editable-header";
import { LanguagePairPicker } from "@/components/language-pair-picker";
import { SharePanel } from "@/components/share-panel";
import { SoundToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type {
	BroadcastLifecycleStatus,
	BroadcastVoiceState,
} from "@/hooks/use-broadcast-recording";
import type { LanguagePair } from "@/lib/languages";
import { cn } from "@/lib/utils";

export const BROADCAST_PANEL_ID = "broadcast-control-panel";

export function BroadcastControlPanel({
	slug,
	title,
	description,
	onTitleChange,
	onDescriptionChange,
	isConnected,
	displayState,
	elapsedLabel,
	languageRoute,
	deviceId,
	onDeviceChange,
	audioDevices,
	voiceState,
	broadcastStatus,
	onRecordPress,
	glossaryCount,
	onOpenGlossary,
	speechSummary,
	onOpenSpeechSettings,
	languagePair,
	audienceLanguages,
	onLanguageChange,
	panelOpen,
	onTogglePanel,
	className,
}: {
	slug: string;
	title: string;
	description?: string;
	onTitleChange: (title: string) => void;
	onDescriptionChange: (description: string) => void;
	isConnected: boolean;
	displayState: BroadcastDisplayState;
	elapsedLabel: string;
	languageRoute: string;
	deviceId: string;
	onDeviceChange: (deviceId: string) => void;
	audioDevices: BroadcastAudioDevices;
	voiceState: BroadcastVoiceState;
	broadcastStatus?: BroadcastLifecycleStatus;
	onRecordPress: () => void;
	glossaryCount: number;
	onOpenGlossary: () => void;
	speechSummary?: string;
	onOpenSpeechSettings?: () => void;
	languagePair: LanguagePair;
	audienceLanguages: string[];
	onLanguageChange: (pair: LanguagePair) => void;
	panelOpen: boolean;
	onTogglePanel: () => void;
	className?: string;
}) {
	const micLocked = voiceState === "recording" || voiceState === "connecting";

	const glossaryCountLabel =
		glossaryCount === 1 ? "1 term" : `${glossaryCount} terms`;

	return (
		<div
			data-broadcast-panel
			className={cn(
				"flex h-full w-[360px] shrink-0 flex-col overflow-y-auto px-5 py-4 normal-case",
				className,
			)}
		>
			<div className="flex items-center justify-between gap-2">
				<Link
					to="/"
					className="inline-flex items-center gap-1 rounded-sm py-1 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
				>
					<Icon name="prev" size={13} />
					<span>dashboard</span>
				</Link>
				<div className="flex items-center gap-1.5">
					{!isConnected ? <SoundToggle size="icon-sm" /> : null}
					<Button
						type="button"
						tone="secondary"
						size="sm"
						className="h-8 gap-1.5 px-2"
						onClick={onTogglePanel}
						aria-expanded={panelOpen}
						aria-controls={BROADCAST_PANEL_ID}
						aria-keyshortcuts="\"
						aria-label="Hide control panel"
						title="Hide control panel (\)"
					>
						<PanelLeftClose className="size-3.5" aria-hidden />
						<span data-kbd-hint aria-hidden>
							\
						</span>
					</Button>
				</div>
			</div>

			<div className="mt-4">
				<EditableHeader
					title={title}
					description={description}
					onTitleChange={onTitleChange}
					onDescriptionChange={onDescriptionChange}
					disabled={isConnected}
					compact
				/>
			</div>

			<div className="mt-4 space-y-3">
				<BroadcastStatusLcd
					state={displayState}
					elapsedLabel={elapsedLabel}
					languageRoute={languageRoute}
				/>

				<BroadcastPrimaryButton
					deviceId={deviceId}
					voiceState={voiceState}
					broadcastStatus={broadcastStatus}
					onRecordPress={onRecordPress}
				/>

				<BroadcastMicRow
					deviceId={deviceId}
					onDeviceChange={onDeviceChange}
					audioDevices={audioDevices}
					locked={micLocked}
				/>
			</div>

			<hr className="my-5 border-border" />

			<SharePanel slug={slug} />

			<div className="mt-auto pt-5">
				<div className="divide-y divide-border/80 border-t border-border">
					{onOpenSpeechSettings ? (
						<button
							type="button"
							onClick={onOpenSpeechSettings}
							className="flex w-full items-center justify-between gap-3 py-2.5 text-left font-mono text-xs transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
						>
							<span className="text-muted-foreground">speech</span>
							<span className="inline-flex min-w-0 items-center gap-1 text-foreground">
								<span className="truncate">{speechSummary ?? "scribe v3"}</span>
								<ChevronRight
									className="size-3.5 shrink-0 opacity-65"
									aria-hidden
								/>
							</span>
						</button>
					) : null}

					<button
						type="button"
						onClick={onOpenGlossary}
						className="flex w-full items-center justify-between gap-3 py-2.5 text-left font-mono text-xs transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
					>
						<span className="text-muted-foreground">glossary</span>
						<span className="inline-flex items-center gap-1 text-foreground">
							<span>{glossaryCountLabel}</span>
							<ChevronRight className="size-3.5 opacity-65" aria-hidden />
						</span>
					</button>

					<div className="flex items-center justify-between gap-3 py-2">
						<span className="font-mono text-xs text-muted-foreground">
							preview
						</span>
						{audienceLanguages.length > 0 ? (
							<LanguagePairPicker
								languages={audienceLanguages}
								pair={languagePair}
								onChange={onLanguageChange}
								size="sm"
								compact
								compactSeparator=" + "
								lowercaseCompact
								className="h-8"
							/>
						) : (
							<span className="font-mono text-xs text-muted-foreground">
								none
							</span>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}

export function BroadcastCollapsedTab({
	panelOpen,
	onTogglePanel,
	className,
}: {
	panelOpen: boolean;
	onTogglePanel: () => void;
	className?: string;
}) {
	return (
		<div
			data-broadcast-edge-tab
			className={cn(
				"flex h-full w-10 shrink-0 flex-col items-center pt-3.5",
				className,
			)}
		>
			<Button
				type="button"
				tone="secondary"
				size="icon-sm"
				className="h-auto w-7 flex-col gap-1 py-1.5"
				onClick={onTogglePanel}
				aria-expanded={panelOpen}
				aria-controls={BROADCAST_PANEL_ID}
				aria-keyshortcuts="\"
				aria-label="Show control panel"
				title="Show control panel (\)"
			>
				<PanelLeftOpen className="size-3.5" aria-hidden />
				<span
					className="font-mono text-[9px] leading-none text-muted-foreground"
					aria-hidden
				>
					\
				</span>
			</Button>
		</div>
	);
}
