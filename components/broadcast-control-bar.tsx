import { ChevronsUpDown, Loader2, Lock, Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import type { useAudioDevices } from "@/components/ui/mic-selector";
import type {
	BroadcastLifecycleStatus,
	BroadcastVoiceState,
} from "@/hooks/use-broadcast-recording";
import { cn } from "@/lib/utils";

export type BroadcastAudioDevices = ReturnType<typeof useAudioDevices>;

type PrimaryButtonPresentation = {
	label: string;
	accessibleLabel: string;
	tone: "primary" | "secondary" | "danger";
	icon: "spinner" | "stop" | "record";
	canShowHint: boolean;
	busy: boolean;
};

function getPrimaryButtonPresentation(
	voiceState: BroadcastVoiceState,
	broadcastStatus: BroadcastLifecycleStatus | undefined,
	compact: boolean,
): PrimaryButtonPresentation {
	if (broadcastStatus === "lost") {
		return {
			label: compact ? "resume" : "resume broadcast",
			accessibleLabel: "Resume broadcast (Space)",
			tone: "primary",
			icon: "record",
			canShowHint: !compact,
			busy: false,
		};
	}

	if (broadcastStatus === "stopping") {
		return {
			label: "finishing…",
			accessibleLabel: "Finishing broadcast",
			tone: "secondary",
			icon: "record",
			canShowHint: false,
			busy: true,
		};
	}

	if (voiceState === "connecting") {
		return {
			label: "connecting…",
			accessibleLabel: "Connecting",
			tone: "primary",
			icon: "spinner",
			canShowHint: false,
			busy: true,
		};
	}

	if (voiceState === "recording") {
		return {
			label: compact ? "stop" : "stop broadcast",
			accessibleLabel: "Stop broadcast (Space)",
			tone: "danger",
			icon: "stop",
			canShowHint: !compact,
			busy: false,
		};
	}

	return {
		label: "go live",
		accessibleLabel: "Go live (Space)",
		tone: "primary",
		icon: "record",
		canShowHint: !compact,
		busy: false,
	};
}

function PrimaryButtonIcon({
	icon,
	compact,
}: {
	icon: PrimaryButtonPresentation["icon"];
	compact: boolean;
}) {
	if (icon === "spinner") {
		return <Loader2 className="size-4 animate-spin" aria-hidden />;
	}

	return <Icon name={icon} size={compact ? 12 : 14} />;
}

export function BroadcastPrimaryButton({
	deviceId,
	voiceState,
	broadcastStatus,
	onRecordPress,
	compact = false,
	showShortcutHint = true,
	className,
}: {
	deviceId: string;
	voiceState: BroadcastVoiceState;
	broadcastStatus?: BroadcastLifecycleStatus;
	onRecordPress: () => void;
	compact?: boolean;
	showShortcutHint?: boolean;
	className?: string;
}) {
	const presentation = getPrimaryButtonPresentation(
		voiceState,
		broadcastStatus,
		compact,
	);

	return (
		<Button
			type="button"
			tone={presentation.tone}
			size={compact ? "sm" : "lg"}
			className={cn(compact ? "shrink-0" : "w-full", className)}
			onClick={onRecordPress}
			disabled={!deviceId || presentation.busy}
			aria-label={presentation.accessibleLabel}
			aria-keyshortcuts="Space"
			title="Space"
		>
			<PrimaryButtonIcon icon={presentation.icon} compact={compact} />
			<span>{presentation.label}</span>
			{showShortcutHint && presentation.canShowHint ? (
				<span className="opacity-75" aria-hidden>
					· space
				</span>
			) : null}
		</Button>
	);
}

export function BroadcastMicRow({
	deviceId,
	onDeviceChange,
	audioDevices,
	locked,
	className,
}: {
	deviceId: string;
	onDeviceChange: (deviceId: string) => void;
	audioDevices: BroadcastAudioDevices;
	locked: boolean;
	className?: string;
}) {
	const { devices, loading, error, hasPermission, requestMicrophoneAccess } =
		audioDevices;

	const currentDevice = devices.find((d) => d.deviceId === deviceId) ||
		devices[0] || {
			label: loading
				? "Loading…"
				: error
					? "Microphone unavailable"
					: "No microphone",
			deviceId: "",
		};

	const handleDropdownOpenChange = (open: boolean) => {
		if (open && !hasPermission && !loading) {
			void requestMicrophoneAccess();
		}
	};

	if (locked) {
		return (
			<div
				title={`Microphone: ${currentDevice.label} (locked while live)`}
				className={cn(
					"flex h-9 items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/50 px-3 font-mono text-xs normal-case text-muted-foreground",
					className,
				)}
			>
				<span className="flex min-w-0 items-center gap-1.5">
					<Mic className="size-3.5 shrink-0 opacity-65" aria-hidden />
					<span className="shrink-0 opacity-70">mic ·</span>
					<span className="truncate text-foreground/80">
						{currentDevice.label}
					</span>
				</span>
				<span className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
					<Lock className="size-3" aria-hidden />
					locked while live
				</span>
			</div>
		);
	}

	return (
		<DropdownMenu presentation="auto" onOpenChange={handleDropdownOpenChange}>
			<DropdownMenuTrigger
				disabled={loading}
				render={
					<Button
						type="button"
						tone="secondary"
						size="sm"
						className={cn(
							"h-9 w-full justify-between px-3 font-mono text-xs normal-case",
							className,
						)}
						aria-label={`Microphone: ${currentDevice.label}`}
					/>
				}
			>
				<span className="flex min-w-0 items-center gap-1.5">
					<Mic className="size-3.5 shrink-0 opacity-70" aria-hidden />
					<span className="shrink-0 text-muted-foreground">mic ·</span>
					<span className="truncate">{currentDevice.label}</span>
				</span>
				<ChevronsUpDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" side="bottom" className="w-72">
				{loading ? (
					<DropdownMenuItem disabled>Loading devices…</DropdownMenuItem>
				) : error ? (
					<DropdownMenuItem disabled>{error}</DropdownMenuItem>
				) : devices.length === 0 ? (
					<DropdownMenuItem disabled>No microphones found</DropdownMenuItem>
				) : (
					<DropdownMenuRadioGroup
						value={deviceId || null}
						onValueChange={(nextValue) => {
							if (nextValue) {
								onDeviceChange(nextValue);
							}
						}}
					>
						{devices.map((device) => (
							<DropdownMenuRadioItem
								key={device.deviceId}
								value={device.deviceId}
								closeOnSelect={false}
							>
								{device.label}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
