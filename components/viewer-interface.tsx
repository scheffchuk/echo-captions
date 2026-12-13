import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Columns2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
	type BroadcastDisplayState,
	BroadcastStatusPip,
	formatElapsedSeconds,
	useBroadcastElapsedSeconds,
} from "@/components/broadcast-status-pip";
import { CaptionColumnShell, CaptionFeed } from "@/components/caption-feed";
import {
	CaptionFeedSkeleton,
	PageLoading,
	SessionNotFound,
} from "@/components/loading-states";
import {
	ViewerLanguageRowButton,
	ViewerSettingsSheet,
} from "@/components/viewer-settings-sheet";
import { api } from "@/convex/_generated/api";
import { useLanguagePairPreference } from "@/hooks/use-language-pair-preference";
import {
	type PublicSessionSegment,
	useSessionCaptionFeed,
} from "@/hooks/use-session-caption-feed";
import type { CaptionFeedItem } from "@/lib/caption-feed-items";
import { getNativeLanguageName, type LanguagePair } from "@/lib/languages";
import { cn } from "@/lib/utils";
import {
	getStoredHighContrast,
	getStoredTextSize,
	setStoredHighContrast,
	setStoredTextSize,
	type ViewerTextSizeStep,
} from "@/lib/viewer-preferences";
import type { BroadcastSpeakerState } from "@/shared/speakers";

export type PublicSessionView = NonNullable<
	FunctionReturnType<typeof api.sessions.getBySlug>
>;

const EMPTY_LANGUAGES: string[] = [];

const WIDE_VIEWPORT_QUERY = "(min-width: 768px)";

const VIEWER_STATE_TO_PIP: Record<
	"live" | "waiting" | "paused",
	BroadcastDisplayState
> = {
	live: "live",
	waiting: "not-started",
	paused: "paused",
};

function useIsWideViewport(): boolean {
	const [isWide, setIsWide] = useState(() => {
		if (typeof window === "undefined" || !window.matchMedia) return false;

		return window.matchMedia(WIDE_VIEWPORT_QUERY).matches;
	});

	useEffect(() => {
		if (typeof window === "undefined" || !window.matchMedia) return;
		const media = window.matchMedia(WIDE_VIEWPORT_QUERY);
		setIsWide(media.matches);

		const onChange = (event: MediaQueryListEvent) => setIsWide(event.matches);
		media.addEventListener("change", onChange);

		return () => media.removeEventListener("change", onChange);
	}, []);

	return isWide;
}

function findOtherLanguage(
	audienceLanguages: readonly string[],
	exclude: string,
): string | undefined {
	return audienceLanguages.find((code) => code !== exclude);
}

export function ViewerInterfaceView({
	session,
	feedItems,
	speakersByBroadcast,
	feedStatus,
	languagePair,
	onLanguagePairChange,
	isWideViewport,
}: {
	session: PublicSessionView | null | undefined;
	feedItems: CaptionFeedItem[];
	speakersByBroadcast?: Record<string, BroadcastSpeakerState>;
	feedStatus: "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";
	languagePair: LanguagePair | null;
	onLanguagePairChange: (pair: LanguagePair) => void;
	isWideViewport?: boolean;
}) {
	const detectedWide = useIsWideViewport();
	const isWide = isWideViewport ?? detectedWide;

	const [textScale, setTextScale] = useState(() => getStoredTextSize());

	const [highContrast, setHighContrast] = useState(() =>
		getStoredHighContrast(),
	);

	const [settingsOpen, setSettingsOpen] = useState(false);

	const audienceLanguages = session?.audienceLanguages ?? EMPTY_LANGUAGES;
	const canUseSideBySide = isWide && audienceLanguages.length >= 2;

	const isDual =
		canUseSideBySide && languagePair !== null && languagePair.length === 2;

	const primaryLanguage = languagePair?.[0] ?? audienceLanguages[0] ?? "en";

	const secondaryLanguage = isDual
		? languagePair[1]
		: findOtherLanguage(audienceLanguages, primaryLanguage);

	const viewerState = !session
		? "loading"
		: session.isLive
			? "live"
			: feedItems.length === 0
				? "waiting"
				: "paused";

	const elapsedSeconds = useBroadcastElapsedSeconds(
		session?.activeBroadcast?.startedAt,
		viewerState === "live",
	);

	const elapsedLabel = formatElapsedSeconds(elapsedSeconds);

	const handleTextScaleChange = (next: ViewerTextSizeStep) => {
		setTextScale(next);
		setStoredTextSize(next);
	};

	const handleHighContrastChange = (enabled: boolean) => {
		setHighContrast(enabled);
		setStoredHighContrast(enabled);
	};

	const selectPrimaryLanguage = (code: string) => {
		if (isDual) {
			if (code === languagePair[1]) {
				onLanguagePairChange([code, languagePair[0]]);

				return;
			}

			onLanguagePairChange([code, languagePair[1]]);

			return;
		}

		onLanguagePairChange([code]);
	};

	const selectSecondaryLanguage = (code: string) => {
		if (code === primaryLanguage) {
			const fallback = findOtherLanguage(audienceLanguages, code);

			if (fallback) {
				onLanguagePairChange([fallback, code]);
			}

			return;
		}

		onLanguagePairChange([primaryLanguage, code]);
	};

	const toggleSideBySide = () => {
		if (!canUseSideBySide) return;

		if (isDual) {
			onLanguagePairChange([primaryLanguage]);

			return;
		}

		const second = findOtherLanguage(audienceLanguages, primaryLanguage);

		if (second) {
			onLanguagePairChange([primaryLanguage, second]);
		}
	};

	if (session === undefined) {
		return <PageLoading message="Loading session…" />;
	}

	if (session === null) {
		return <SessionNotFound variant="audience" />;
	}

	const pipState: BroadcastDisplayState =
		viewerState === "loading"
			? "not-started"
			: VIEWER_STATE_TO_PIP[viewerState];

	const emptyMessage =
		viewerState === "live" ? "Listening…" : "No captions yet";

	const isLoadingFirstPage = feedStatus === "LoadingFirstPage";

	const primaryLabel = getNativeLanguageName(primaryLanguage);

	const bottomKeyLabel =
		isDual && secondaryLanguage
			? `${primaryLabel} · ${getNativeLanguageName(secondaryLanguage)}`
			: primaryLabel;

	const captionColumn = (code: string, options?: { bare?: boolean }) => (
		<CaptionColumnShell
			key={code}
			className="min-h-0 flex-1"
			languageCode={code}
			headerLabel={getNativeLanguageName(code)}
			showLabel={isDual}
			bare={options?.bare ?? !isDual}
		>
			{isLoadingFirstPage ? (
				<CaptionFeedSkeleton className="p-5 sm:p-8" />
			) : (
				<CaptionFeed
					className={cn(
						isDual
							? "p-4 pb-8 sm:p-6"
							: "mx-auto w-full max-w-3xl px-5 pt-4 pb-28 sm:px-8",
					)}
					jumpButtonClassName={isDual ? "bottom-4" : "bottom-20"}
					items={feedItems}
					speakersByBroadcast={speakersByBroadcast}
					languageCode={code}
					textScale={textScale}
					loadingMore={feedStatus === "LoadingMore"}
					emptyMessage={emptyMessage}
					animateEntries
					bottomAnchored
				/>
			)}
		</CaptionColumnShell>
	);

	return (
		<main
			className={cn(
				"viewer-light flex h-dvh flex-col bg-background text-foreground",
				highContrast && "viewer-high-contrast",
			)}
		>
			<div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-2 sm:px-6">
				<BroadcastStatusPip
					state={pipState}
					elapsedLabel={viewerState === "live" ? elapsedLabel : undefined}
				/>
				{session.title ? (
					<h1 className="min-w-0 truncate text-right font-sans text-xs font-medium text-muted-foreground sm:text-sm">
						{session.title}
					</h1>
				) : null}
			</div>

			{viewerState === "waiting" ? (
				<div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col justify-center px-6 pb-24">
					<h2 className="font-sans text-2xl font-medium tracking-tight text-foreground text-balance sm:text-[28px] sm:leading-tight">
						Captions start when the speaker goes live.
					</h2>
					<p className="mt-2.5 font-sans text-sm leading-relaxed text-muted-foreground text-pretty">
						Pick your language now. This page updates by itself — keep it open.
					</p>
					{audienceLanguages.length > 0 ? (
						<div className="mt-7 flex flex-col gap-2.5">
							{audienceLanguages.map((code) => (
								<ViewerLanguageRowButton
									key={code}
									code={code}
									selected={code === primaryLanguage}
									onSelect={() => selectPrimaryLanguage(code)}
								/>
							))}
						</div>
					) : null}
				</div>
			) : isDual && secondaryLanguage ? (
				<div className="grid min-h-0 flex-1 grid-cols-2 gap-4 px-4 pt-2 pb-24 sm:px-6">
					{captionColumn(primaryLanguage)}
					{captionColumn(secondaryLanguage)}
				</div>
			) : (
				<div className="flex min-h-0 flex-1 flex-col">
					{captionColumn(primaryLanguage, { bare: true })}
				</div>
			)}

			<div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
				<div className="pointer-events-auto inline-flex items-center gap-2">
					<button
						type="button"
						data-viewer-bottom-key
						aria-haspopup="dialog"
						aria-expanded={settingsOpen}
						aria-label={`Caption settings (${bottomKeyLabel})`}
						onClick={() => setSettingsOpen(true)}
					>
						<span className="max-w-44 truncate font-sans font-medium">
							{bottomKeyLabel}
						</span>
						<span
							aria-hidden
							className="h-3.5 w-px shrink-0 bg-current opacity-20"
						/>
						<span className="font-sans font-medium">Aa</span>
					</button>

					{canUseSideBySide ? (
						<button
							type="button"
							data-viewer-bottom-key
							data-active={isDual ? "" : undefined}
							aria-pressed={isDual}
							onClick={toggleSideBySide}
						>
							<Columns2 className="size-3.5 shrink-0" aria-hidden />
							<span className="font-mono text-[11px] uppercase tracking-wider">
								side by side
							</span>
						</button>
					) : null}
				</div>
			</div>

			<ViewerSettingsSheet
				open={settingsOpen}
				onOpenChange={setSettingsOpen}
				audienceLanguages={audienceLanguages}
				primaryLanguage={primaryLanguage}
				secondaryLanguage={secondaryLanguage}
				showSideBySide={isDual}
				onSelectPrimaryLanguage={selectPrimaryLanguage}
				onSelectSecondaryLanguage={selectSecondaryLanguage}
				textScale={textScale}
				onTextScaleChange={handleTextScaleChange}
				highContrast={highContrast}
				onHighContrastChange={handleHighContrastChange}
			/>
		</main>
	);
}

export function ViewerInterface({
	slug,
	initialSession,
	initialSegments,
}: {
	slug: string;
	initialSession?: PublicSessionView | null;
	initialSegments?: readonly PublicSessionSegment[];
}) {
	const liveSession = useQuery(api.sessions.getBySlug, { slug });
	const session = liveSession !== undefined ? liveSession : initialSession;
	const querySessionId = session?._id;

	const audienceLanguages: string[] =
		session?.audienceLanguages ?? EMPTY_LANGUAGES;

	const { languagePair, changeLanguagePair } = useLanguagePairPreference(
		slug,
		audienceLanguages,
		"viewer",
	);

	const { feedItems, status } = useSessionCaptionFeed(
		querySessionId,
		initialSegments,
	);

	const speakersByBroadcast = useQuery(
		api.broadcasts.listSpeakersBySession,
		querySessionId ? { sessionId: querySessionId } : "skip",
	);

	return (
		<ViewerInterfaceView
			session={session}
			feedItems={feedItems}
			speakersByBroadcast={speakersByBroadcast}
			feedStatus={status}
			languagePair={languagePair}
			onLanguagePairChange={changeLanguagePair}
		/>
	);
}
