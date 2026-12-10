import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import type {
	BroadcastLifecycleStatus,
	BroadcastVoiceState,
} from "@/hooks/use-broadcast-recording";
import { cn } from "@/lib/utils";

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

export function useBroadcastElapsedSeconds(
	startedAt: number | null | undefined,
	isRunning: boolean,
): number {
	const [elapsedSeconds, setElapsedSeconds] = useState(0);

	useEffect(() => {
		if (!isRunning || startedAt === null || startedAt === undefined) {
			setElapsedSeconds(0);

			return;
		}

		const update = () => {
			setElapsedSeconds(
				Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
			);
		};

		update();
		const intervalId = window.setInterval(update, 1000);

		return () => window.clearInterval(intervalId);
	}, [isRunning, startedAt]);

	return elapsedSeconds;
}

export function formatLanguageRoute(
	spokenLanguages: readonly string[],
	audienceLanguages: readonly string[],
): string {
	const sources =
		spokenLanguages.length > 0
			? spokenLanguages
			: audienceLanguages.slice(0, 1);

	const targets = audienceLanguages.filter((code) => !sources.includes(code));

	if (sources.length === 0) return "";

	if (targets.length === 0) return sources.join(", ");

	return `${sources.join(", ")} → ${targets.join(", ")}`;
}

function StatusDot({ state }: { state: BroadcastDisplayState }) {
	if (state === "connecting") {
		return (
			<Loader2
				className="size-3 shrink-0 animate-spin text-foreground/75"
				aria-hidden
			/>
		);
	}

	const colorClass =
		state === "live" || state === "lost"
			? "bg-[#d93025] shadow-[0_0_6px_rgba(217,48,37,0.55)]"
			: state === "stopping" || state === "paused"
				? "bg-amber-600"
				: "bg-foreground/30";

	return (
		<span
			className={cn("inline-block size-2 shrink-0 rounded-full", colorClass)}
			aria-hidden
		/>
	);
}

const STATUS_COPY: Record<
	BroadcastDisplayState,
	{
		pipLabel: string;
		tag: string;
		barHeadline: string;
		panelHeadline: string;
		subVerb: string;
	}
> = {
	live: {
		pipLabel: "LIVE",
		tag: "BROADCAST // ON AIR",
		barHeadline: "LIVE",
		panelHeadline: "LIVE",
		subVerb: "listening",
	},
	connecting: {
		pipLabel: "Connecting",
		tag: "BROADCAST // CONNECTING",
		barHeadline: "CONNECTING",
		panelHeadline: "CONNECTING",
		subVerb: "connecting",
	},
	lost: {
		pipLabel: "Broadcast lost",
		tag: "BROADCAST // LOST",
		barHeadline: "BROADCAST LOST",
		panelHeadline: "BROADCAST LOST",
		subVerb: "connection lost",
	},
	stopping: {
		pipLabel: "Finishing",
		tag: "BROADCAST // FINISHING",
		barHeadline: "FINISHING…",
		panelHeadline: "FINISHING…",
		subVerb: "finishing captions",
	},
	idle: {
		pipLabel: "Ready",
		tag: "BROADCAST // STANDBY",
		barHeadline: "READY",
		panelHeadline: "Ready",
		subVerb: "ready",
	},
	"not-started": {
		pipLabel: "NOT STARTED",
		tag: "BROADCAST // NOT STARTED",
		barHeadline: "NOT STARTED",
		panelHeadline: "NOT STARTED",
		subVerb: "not started",
	},
	paused: {
		pipLabel: "PAUSED",
		tag: "BROADCAST // PAUSED",
		barHeadline: "PAUSED",
		panelHeadline: "PAUSED",
		subVerb: "paused",
	},
};

export function BroadcastStatusPip({
	state,
	elapsedLabel,
	className,
}: {
	state: BroadcastDisplayState;
	elapsedLabel?: string;
	className?: string;
}) {
	const copy = STATUS_COPY[state];

	const label =
		state === "live"
			? elapsedLabel
				? `LIVE ${elapsedLabel}`
				: "LIVE"
			: copy.pipLabel;

	return (
		<div
			data-status-pip
			data-tone={state === "lost" ? "danger" : undefined}
			role="status"
			aria-live="polite"
			className={cn("shrink-0 normal-case", className)}
		>
			<StatusDot state={state} />
			<span
				className={cn(
					(state === "live" || state === "not-started" || state === "paused") &&
						"font-semibold tracking-wider",
				)}
			>
				{label}
			</span>
		</div>
	);
}

export function BroadcastStatusLcd({
	state,
	elapsedLabel,
	languageRoute,
	variant = "panel",
	className,
}: {
	state: BroadcastDisplayState;
	elapsedLabel: string;
	languageRoute: string;
	variant?: "panel" | "bar";
	className?: string;
}) {
	const copy = STATUS_COPY[state];

	const subline = languageRoute
		? `${copy.subVerb} · ${languageRoute}`
		: copy.subVerb;

	const barHeadline =
		state === "live" ? `LIVE ${elapsedLabel}` : copy.barHeadline;

	const panelHeadline =
		state === "live" ? `LIVE ${elapsedLabel}` : copy.panelHeadline;

	if (variant === "bar") {
		return (
			<div
				data-broadcast-lcd
				role="status"
				aria-live="polite"
				className={cn(
					"flex items-center justify-between gap-3 px-3 py-2 font-mono normal-case",
					className,
				)}
			>
				<div className="flex min-w-0 items-center gap-2">
					<StatusDot state={state} />
					<span className="truncate text-xs font-semibold tabular-nums tracking-wider">
						{barHeadline}
					</span>
				</div>
				<span className="shrink-0 truncate text-[11px] opacity-75">
					{copy.subVerb}
				</span>
			</div>
		);
	}

	return (
		<div
			data-broadcast-lcd
			role="status"
			aria-live="polite"
			className={cn(
				"flex flex-col gap-1.5 px-3.5 py-3 font-mono normal-case",
				className,
			)}
		>
			<span className="text-[9px] font-medium uppercase tracking-[0.14em] opacity-65">
				{copy.tag}
			</span>
			<div className="flex items-center gap-2.5">
				<StatusDot state={state} />
				<span className="text-lg font-semibold leading-none tabular-nums tracking-wide">
					{panelHeadline}
				</span>
			</div>
			<p className="truncate text-[11px] leading-snug opacity-70">{subline}</p>
		</div>
	);
}
