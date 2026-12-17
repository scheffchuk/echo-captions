import type {
	BroadcastLifecycleStatus,
	BroadcastVoiceState,
} from "@/hooks/use-broadcast-recording";

export type BroadcastDisplayState =
	| "live"
	| "connecting"
	| "lost"
	| "stopping"
	| "idle"
	| "not-started"
	| "paused";

export function deriveBroadcastDisplayState({
	voiceState,
	broadcastStatus,
	isLive,
}: {
	voiceState: BroadcastVoiceState;
	broadcastStatus?: BroadcastLifecycleStatus;
	isLive: boolean;
}): BroadcastDisplayState {
	if (broadcastStatus === "lost") return "lost";

	if (broadcastStatus === "stopping") return "stopping";

	if (voiceState === "connecting") return "connecting";

	if (voiceState === "recording" || isLive) return "live";

	return "idle";
}

export function formatElapsedSeconds(totalSeconds: number): string {
	const safeSeconds = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(safeSeconds / 3600);
	const minutes = Math.floor((safeSeconds % 3600) / 60);
	const seconds = safeSeconds % 60;

	return [hours, minutes, seconds]
		.map((part) => String(part).padStart(2, "0"))
		.join(":");
}

export function formatLanguageRoute(
	audienceLanguages: readonly string[],
): string {
	return audienceLanguages.join(", ");
}
