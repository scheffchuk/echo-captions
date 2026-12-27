import { useQuery } from "convex/react";
import { Columns2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import {
	type BroadcastDisplayState,
	BroadcastStatusPip,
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
import { useBroadcastElapsedSeconds } from "@/hooks/use-broadcast-elapsed-seconds";
import { useLanguagePairPreference } from "@/hooks/use-language-pair-preference";
import {
	type PublicSessionSegment,
	useSessionCaptionFeed,
} from "@/hooks/use-session-caption-feed";
import { formatElapsedSeconds } from "@/lib/broadcast-status";
import type { CaptionFeedItem } from "@/lib/caption-feed-items";
import { getNativeLanguageName, type LanguagePair } from "@/lib/languages";
import { cn } from "@/lib/utils";
import {
	getStoredHighContrast,
	getStoredTextSize,
	setStoredHighContrast,
	setStoredTextSize,
	subscribeViewerPreferences,
	type ViewerTextSizeStep,
} from "@/lib/viewer-preferences";
import type { FunctionReturnType } from "@/shared/convex-types";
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

function subscribeWideViewport(onStoreChange: () => void): () => void {
	if (typeof window === "undefined" || !window.matchMedia) return () => {};

	const media = window.matchMedia(WIDE_VIEWPORT_QUERY);
	media.addEventListener("change", onStoreChange);

	return () => media.removeEventListener("change", onStoreChange);
}

function getWideViewportSnapshot(): boolean {
	if (typeof window === "undefined" || !window.matchMedia) return false;

	return window.matchMedia(WIDE_VIEWPORT_QUERY).matches;
}

function getFalseServerSnapshot(): boolean {
	return false;
}

function getDefaultTextSizeServerSnapshot(): number {
	return 1;
}

function useIsWideViewport(): boolean {
	return useSyncExternalStore(
		subscribeWideViewport,
		getWideViewportSnapshot,
		getFalseServerSnapshot,
	);
}

function findOtherLanguage(
	audienceLanguages: readonly string[],
	exclude: string,
): string | undefined {
	return audienceLanguages.find((code) => code !== exclude);
}

type ViewerState = "loading" | "live" | "waiting" | "paused";

function deriveViewerState(
	session: PublicSessionView | null | undefined,
	itemCount: number,
): ViewerState {
	if (!session) return "loading";

	if (session.isLive) return "live";

	return itemCount === 0 ? "waiting" : "paused";
}

function ViewerCaptionColumn({
	code,
	bare,
	isDual,
	isLoadingFirstPage,
	feedItems,
	speakersByBroadcast,
	textScale,
	loadingMore,
	emptyMessage,
}: {
	code: string;
	bare: boolean;
	isDual: boolean;
	isLoadingFirstPage: boolean;
	feedItems: CaptionFeedItem[];
	speakersByBroadcast?: Record<string, BroadcastSpeakerState>;
	textScale: number;
	loadingMore: boolean;
	emptyMessage: string;
}) {
	return (
		<CaptionColumnShell
			className="min-h-0 flex-1"
			languageCode={code}
			headerLabel={getNativeLanguageName(code)}
			showLabel={isDual}
			bare={bare}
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
					loadingMore={loadingMore}
					emptyMessage={emptyMessage}
					animateEntries
					bottomAnchored
				/>
			)}
		</CaptionColumnShell>
	);
}

function ViewerWaitingStage({
	audienceLanguages,
	primaryLanguage,
	onSelectPrimaryLanguage,
}: {
	audienceLanguages: readonly string[];
	primaryLanguage: string;
	onSelectPrimaryLanguage: (code: string) => void;
}) {
	return (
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
							onSelect={() => onSelectPrimaryLanguage(code)}
						/>
					))}
				</div>
			) : null}
		</div>
	);
}

function ViewerBottomBar({
	bottomKeyLabel,
	settingsOpen,
	canUseSideBySide,
	isDual,
	onOpenSettings,
	onToggleSideBySide,
}: {
	bottomKeyLabel: string;
	settingsOpen: boolean;
	canUseSideBySide: boolean;
	isDual: boolean;
	onOpenSettings: () => void;
	onToggleSideBySide: () => void;
}) {
	return (
		<div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
			<div className="pointer-events-auto inline-flex items-center gap-2">
				<button
					type="button"
					data-viewer-bottom-key
					aria-haspopup="dialog"
					aria-expanded={settingsOpen}
					aria-label={`Caption settings (${bottomKeyLabel})`}
					onClick={onOpenSettings}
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
						onClick={onToggleSideBySide}
					>
						<Columns2 className="size-3.5 shrink-0" aria-hidden />
						<span className="font-mono text-[11px] uppercase tracking-wider">
							side by side
						</span>
					</button>
				) : null}
			</div>
		</div>
	);
}

function nextPrimaryLanguagePair(
	code: string,
	isDual: boolean,
	languagePair: LanguagePair | null,
): LanguagePair {
	if (!isDual || !languagePair || languagePair.length !== 2) return [code];

	if (code === languagePair[1]) return [code, languagePair[0]];

	return [code, languagePair[1]];
}

function nextSecondaryLanguagePair(
	code: string,
	primaryLanguage: string,
	audienceLanguages: readonly string[],
): LanguagePair | null {
	if (code !== primaryLanguage) return [primaryLanguage, code];

	const fallback = findOtherLanguage(audienceLanguages, code);

	return fallback ? [fallback, code] : null;
}

function resolveViewerLanguages(
	audienceLanguages: readonly string[],
	languagePair: LanguagePair | null,
	isWide: boolean,
) {
	const canUseSideBySide = isWide && audienceLanguages.length >= 2;

	const isDual =
		canUseSideBySide && languagePair !== null && languagePair.length === 2;

	const primaryLanguage = languagePair?.[0] ?? audienceLanguages[0] ?? "en";

	const secondaryLanguage = isDual
		? languagePair[1]
		: findOtherLanguage(audienceLanguages, primaryLanguage);

	const primaryLabel = getNativeLanguageName(primaryLanguage);

	const bottomKeyLabel =
		isDual && secondaryLanguage
			? `${primaryLabel} · ${getNativeLanguageName(secondaryLanguage)}`
			: primaryLabel;

	return {
		canUseSideBySide,
		isDual,
		primaryLanguage,
		secondaryLanguage,
		bottomKeyLabel,
	};
}

function ViewerStage({
	viewerState,
	audienceLanguages,
	primaryLanguage,
	secondaryLanguage,
	isDual,
	feedStatus,
	feedItems,
	speakersByBroadcast,
	textScale,
	onSelectPrimaryLanguage,
}: {
	viewerState: ViewerState;
	audienceLanguages: readonly string[];
	primaryLanguage: string;
	secondaryLanguage: string | undefined;
	isDual: boolean;
	feedStatus: "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";
	feedItems: CaptionFeedItem[];
	speakersByBroadcast?: Record<string, BroadcastSpeakerState>;
	textScale: number;
	onSelectPrimaryLanguage: (code: string) => void;
}) {
	if (viewerState === "waiting") {
		return (
			<ViewerWaitingStage
				audienceLanguages={audienceLanguages}
				primaryLanguage={primaryLanguage}
				onSelectPrimaryLanguage={onSelectPrimaryLanguage}
			/>
		);
	}

	const isLoadingFirstPage = feedStatus === "LoadingFirstPage";
	const loadingMore = feedStatus === "LoadingMore";

	const emptyMessage =
		viewerState === "live" ? "Listening…" : "No captions yet";

	if (isDual && secondaryLanguage) {
		return (
			<div className="grid min-h-0 flex-1 grid-cols-2 gap-4 px-4 pt-2 pb-24 sm:px-6">
				<ViewerCaptionColumn
					code={primaryLanguage}
					bare={false}
					isDual={isDual}
					isLoadingFirstPage={isLoadingFirstPage}
					feedItems={feedItems}
					speakersByBroadcast={speakersByBroadcast}
					textScale={textScale}
					loadingMore={loadingMore}
					emptyMessage={emptyMessage}
				/>
				<ViewerCaptionColumn
					code={secondaryLanguage}
					bare={false}
					isDual={isDual}
					isLoadingFirstPage={isLoadingFirstPage}
					feedItems={feedItems}
					speakersByBroadcast={speakersByBroadcast}
					textScale={textScale}
					loadingMore={loadingMore}
					emptyMessage={emptyMessage}
				/>
			</div>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<ViewerCaptionColumn
				code={primaryLanguage}
				bare
				isDual={isDual}
				isLoadingFirstPage={isLoadingFirstPage}
				feedItems={feedItems}
				speakersByBroadcast={speakersByBroadcast}
				textScale={textScale}
				loadingMore={loadingMore}
				emptyMessage={emptyMessage}
			/>
		</div>
	);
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

	const textScale = useSyncExternalStore(
		subscribeViewerPreferences,
		getStoredTextSize,
		getDefaultTextSizeServerSnapshot,
	);

	const highContrast = useSyncExternalStore(
		subscribeViewerPreferences,
		getStoredHighContrast,
		getFalseServerSnapshot,
	);

	const [settingsOpen, setSettingsOpen] = useState(false);

	const audienceLanguages = session?.audienceLanguages ?? EMPTY_LANGUAGES;

	const {
		canUseSideBySide,
		isDual,
		primaryLanguage,
		secondaryLanguage,
		bottomKeyLabel,
	} = resolveViewerLanguages(audienceLanguages, languagePair, isWide);

	const viewerState = deriveViewerState(session, feedItems.length);

	const elapsedSeconds = useBroadcastElapsedSeconds(
		session?.activeBroadcast?.startedAt,
		viewerState === "live",
	);

	const elapsedLabel = formatElapsedSeconds(elapsedSeconds);

	const selectPrimaryLanguage = (code: string) => {
		onLanguagePairChange(nextPrimaryLanguagePair(code, isDual, languagePair));
	};

	const selectSecondaryLanguage = (code: string) => {
		const next = nextSecondaryLanguagePair(
			code,
			primaryLanguage,
			audienceLanguages,
		);

		if (next) onLanguagePairChange(next);
	};

	const toggleSideBySide = () => {
		if (!canUseSideBySide) return;

		if (isDual) {
			onLanguagePairChange([primaryLanguage]);

			return;
		}

		const second = findOtherLanguage(audienceLanguages, primaryLanguage);

		if (second) onLanguagePairChange([primaryLanguage, second]);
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

			<ViewerStage
				viewerState={viewerState}
				audienceLanguages={audienceLanguages}
				primaryLanguage={primaryLanguage}
				secondaryLanguage={secondaryLanguage}
				isDual={isDual}
				feedStatus={feedStatus}
				feedItems={feedItems}
				speakersByBroadcast={speakersByBroadcast}
				textScale={textScale}
				onSelectPrimaryLanguage={selectPrimaryLanguage}
			/>

			<ViewerBottomBar
				bottomKeyLabel={bottomKeyLabel}
				settingsOpen={settingsOpen}
				canUseSideBySide={canUseSideBySide}
				isDual={isDual}
				onOpenSettings={() => setSettingsOpen(true)}
				onToggleSideBySide={toggleSideBySide}
			/>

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
				onTextScaleChange={(next: ViewerTextSizeStep) =>
					setStoredTextSize(next)
				}
				highContrast={highContrast}
				onHighContrastChange={setStoredHighContrast}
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
