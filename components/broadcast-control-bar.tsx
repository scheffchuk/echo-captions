import { Loader2 } from "lucide-react";
import { LanguagePairPicker } from "@/components/language-pair-picker";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { MicSelector } from "@/components/ui/mic-selector";
import {
	Toolbar,
	ToolbarGroup,
	ToolbarSeparator,
} from "@/components/ui/toolbar";
import type {
	BroadcastLifecycleStatus,
	BroadcastVoiceState,
} from "@/hooks/use-broadcast-recording";
import type { LanguagePair } from "@/lib/languages";
import { cn } from "@/lib/utils";

export function BroadcastControlBar({
	deviceId,
	onDeviceChange,
	voiceState,
	broadcastStatus,
	onRecordPress,
	languagePair,
	audienceLanguages,
	onLanguageChange,
	onMicError,
	className,
}: {
	deviceId: string;
	onDeviceChange: (deviceId: string) => void;
	voiceState: BroadcastVoiceState;
	broadcastStatus?: BroadcastLifecycleStatus;
	onRecordPress: () => void;
	languagePair: LanguagePair;
	audienceLanguages: string[];
	onLanguageChange: (pair: LanguagePair) => void;
	onMicError?: (message: string) => void;
	className?: string;
}) {
	const isVoiceActive = voiceState === "recording";
	const isConnecting = voiceState === "connecting";
	const isLost = broadcastStatus === "lost";
	const isStopping = broadcastStatus === "stopping";
	const micSelectorDisabled = isVoiceActive || isConnecting;
	const recordDisabled = !deviceId || isConnecting || isStopping;

	const recordLabel = isLost
		? "Resume"
		: isStopping
			? "Finishing…"
			: isConnecting
				? "Connecting…"
				: isVoiceActive
					? "Stop"
					: "Go live";

	return (
		<div className={cn("flex justify-center", className)}>
			<div data-control-deck className="w-fit max-w-full px-3 py-2.5">
				<Toolbar aria-label="Broadcast controls">
					<div className="flex shrink-0 items-center">
						{audienceLanguages.length > 0 ? (
							<LanguagePairPicker
								languages={audienceLanguages}
								pair={languagePair}
								onChange={onLanguageChange}
								size="sm"
								compact
							/>
						) : (
							<span className="px-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
								No display languages
							</span>
						)}
					</div>
					<ToolbarGroup aria-label="Audio and recording" className="shrink-0">
						<MicSelector
							value={deviceId}
							onValueChange={onDeviceChange}
							disabled={micSelectorDisabled}
							onError={onMicError}
						/>
						<ToolbarSeparator className="mx-1" />
						<Button
							tone={isVoiceActive && !isLost ? "danger" : "primary"}
							size="default"
							className="min-w-28"
							onClick={onRecordPress}
							disabled={recordDisabled}
							aria-label={`${recordLabel} (Space)`}
							aria-keyshortcuts="Space"
							title="Space"
						>
							{isConnecting ? (
								<Loader2 className="size-4 animate-spin" />
							) : isVoiceActive ? (
								<Icon name="stop" size={14} />
							) : (
								<Icon name="record" size={14} />
							)}
							{recordLabel}
						</Button>
					</ToolbarGroup>
				</Toolbar>
			</div>
		</div>
	);
}
