import { Link } from "@tanstack/react-router";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { useMutation, useQuery } from "convex/react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
	type ReactNode,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import {
	type BroadcastAudioDevices,
	BroadcastMicRow,
	BroadcastPrimaryButton,
} from "@/components/broadcast-control-bar";
import { BroadcastGlossaryPanel } from "@/components/broadcast-glossary-panel";
import {
	BROADCAST_PANEL_ID,
	BroadcastCollapsedTab,
	BroadcastControlPanel,
} from "@/components/broadcast-panel";
import { BroadcastSpeechSettingsDialog } from "@/components/broadcast-speech-settings";
import {
	BroadcastStatusLcd,
	BroadcastStatusPip,
	useBroadcastElapsedSeconds,
} from "@/components/broadcast-status-pip";
import { CaptionColumnShell, CaptionFeed } from "@/components/caption-feed";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { LanguagePairPicker } from "@/components/language-pair-picker";
import { LazyQRCode } from "@/components/lazy-qr-code";
import { PageLoading, SessionNotFound } from "@/components/loading-states";
import { OperatorCaptionFeed } from "@/components/operator-caption-feed";
import { OperatorChrome } from "@/components/operator-chrome";
import { MobileAudienceRow } from "@/components/share-panel";
import { SoundToggle } from "@/components/theme-toggle";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Display } from "@/components/ui/display";
import { Icon } from "@/components/ui/icon";
import { useAudioDevices } from "@/components/ui/mic-selector";
import { toast } from "@/components/ui/toast";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatRejectedCaptures } from "@/hooks/broadcast-capture";
import { ignorePresentedBroadcastError } from "@/hooks/broadcast-model";
import {
	type BroadcastLifecycleStatus,
	type BroadcastVoiceState,
	useBroadcastRecording,
} from "@/hooks/use-broadcast-recording";
import { useLanguagePairPreference } from "@/hooks/use-language-pair-preference";
import { useSessionOperatorCommits } from "@/hooks/use-session-operator-commits";
import {
	getStoredMicDevice,
	getStoredPanelOpen,
	setStoredMicDevice,
	setStoredPanelOpen,
	subscribePanelOpen,
} from "@/lib/broadcast-preferences";
import {
	deriveBroadcastDisplayState,
	formatElapsedSeconds,
	formatLanguageRoute,
} from "@/lib/broadcast-status";
import type { CaptionFeedItem } from "@/lib/caption-feed-items";
import { getCommonLanguageName, type LanguagePair } from "@/lib/languages";
import {
	mergeOperatorCommitProjections,
	operatorCommitsToFeedItems,
} from "@/lib/operator-commit-feed";
import { getCachedSessionId } from "@/lib/session-id-cache";
import { cn } from "@/lib/utils";
import { getViewerUrl } from "@/lib/viewer-url";
import {
	buildSessionKeytermLibrary,
	parseAndValidateKeytermLibrary,
	partitionGlossaryKeyterms,
} from "@/shared/keyterms";
import type {
	BroadcastSpeakerState,
	BroadcastSpeakersMap,
} from "@/shared/speakers";
import {
	formatSpeechConfigSummary,
	resolveSessionSpeechConfig,
} from "@/shared/speechConfig";
import type { TranslationMapping } from "@/shared/translationMappings";

const EMPTY_LANGUAGES: string[] = [];

const MOBILE_PANEL_ID = "broadcast-mobile-panel";

function subscribeNoop(): () => void {
	return () => {};
}

function getTrueSnapshot(): boolean {
	return true;
}

function getFalseSnapshot(): boolean {
	return false;
}

function hasOpenOverlayInDom(): boolean {
	if (typeof document === "undefined") return false;

	return Boolean(
		document.querySelector(
			'[data-kit="popover"][data-open], [data-kit="popup"][data-open], [data-kit="dialog"][data-open], [role="dialog"], [role="alertdialog"], [role="menu"]',
		),
	);
}

function DesktopBroadcastCaptions({
	isDual,
	lang1,
	lang2,
	operatorCaptions,
	feedItems,
	speakersByBroadcast,
	partialText,
	partialSpeakerLabel,
	captionEmptyMessage,
}: {
	isDual: boolean;
	lang1: string;
	lang2: string;
	operatorCaptions: ReturnType<typeof useSessionOperatorCommits>;
	feedItems: CaptionFeedItem[];
	speakersByBroadcast?: Record<string, BroadcastSpeakerState>;
	partialText?: string;
	partialSpeakerLabel?: string;
	captionEmptyMessage: string;
}) {
	if (!isDual) {
		return (
			<CaptionColumnShell className="min-h-0 flex-1" languageCode={lang1}>
				<OperatorCaptionFeed
					operator={operatorCaptions}
					className="p-4"
					items={feedItems}
					speakersByBroadcast={speakersByBroadcast}
					languageCode={lang1}
					partialText={partialText}
					partialSpeakerLabel={partialSpeakerLabel}
					showPartial
					emptyMessage={captionEmptyMessage}
					animateEntries
					bottomAnchored
					fadeOlder
				/>
			</CaptionColumnShell>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden md:flex-row">
			<CaptionColumnShell className="min-h-0 flex-1" languageCode={lang1}>
				<OperatorCaptionFeed
					operator={operatorCaptions}
					className="p-4"
					items={feedItems}
					speakersByBroadcast={speakersByBroadcast}
					languageCode={lang1}
					partialText={partialText}
					partialSpeakerLabel={partialSpeakerLabel}
					showPartial
					emptyMessage={captionEmptyMessage}
					animateEntries
					bottomAnchored
					fadeOlder
				/>
			</CaptionColumnShell>
			<CaptionColumnShell className="min-h-0 flex-1" languageCode={lang2}>
				<CaptionFeed
					className="p-4"
					items={feedItems}
					speakersByBroadcast={speakersByBroadcast}
					languageCode={lang2}
					partialText={partialText}
					partialSpeakerLabel={partialSpeakerLabel}
					showPartial={false}
					emptyMessage={captionEmptyMessage}
					animateEntries
					bottomAnchored
					fadeOlder
				/>
			</CaptionColumnShell>
		</div>
	);
}

function MobileBroadcastLayout({
	slug,
	title,
	panelOpen,
	togglePanel,
	isConnected,
	displayState,
	elapsedLabel,
	languageRoute,
	notices,
	mobilePreviewLanguage,
	audienceLanguages,
	languagePair,
	onLanguageChange,
	operatorCaptions,
	feedItems,
	speakersByBroadcast,
	partialText,
	partialSpeakerLabel,
	captionEmptyMessage,
	deviceId,
	onDeviceChange,
	audioDevices,
	micLocked,
	voiceState,
	broadcastStatus,
	onRecordPress,
	onGlossaryOpenChange,
	onSpeechSettingsOpenChange,
	onOpenQr,
}: {
	slug: string;
	title: string;
	panelOpen: boolean;
	togglePanel: () => void;
	isConnected: boolean;
	displayState: ReturnType<typeof deriveBroadcastDisplayState>;
	elapsedLabel: string;
	languageRoute: string;
	notices: ReactNode;
	mobilePreviewLanguage: string;
	audienceLanguages: string[];
	languagePair: LanguagePair;
	onLanguageChange: (pair: LanguagePair) => void;
	operatorCaptions: ReturnType<typeof useSessionOperatorCommits>;
	feedItems: CaptionFeedItem[];
	speakersByBroadcast?: Record<string, BroadcastSpeakerState>;
	partialText?: string;
	partialSpeakerLabel?: string;
	captionEmptyMessage: string;
	deviceId: string;
	onDeviceChange: (deviceId: string) => void;
	audioDevices: BroadcastAudioDevices;
	micLocked: boolean;
	voiceState: BroadcastVoiceState;
	broadcastStatus?: BroadcastLifecycleStatus;
	onRecordPress: () => void;
	onGlossaryOpenChange: (open: boolean) => void;
	onSpeechSettingsOpenChange?: (open: boolean) => void;
	onOpenQr: () => void;
}) {
	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:hidden">
			<header
				data-hardware-bar
				className="flex shrink-0 items-center justify-between gap-2 px-3.5 py-2.5 normal-case"
			>
				<div className="flex min-w-0 flex-1 items-center gap-1.5">
					<Link
						to="/"
						aria-label="Back to dashboard"
						className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
					>
						<Icon name="prev" size={16} />
					</Link>
					<h1 className="min-w-0 truncate font-sans text-sm font-semibold text-foreground">
						{title.trim() || "Untitled"}
					</h1>
				</div>

				<div className="flex shrink-0 items-center gap-1.5">
					{panelOpen ? (
						<>
							{!isConnected ? <SoundToggle size="icon-sm" /> : null}
							{onSpeechSettingsOpenChange ? (
								<button
									type="button"
									onClick={() => onSpeechSettingsOpenChange(true)}
									className="rounded-md px-2 py-1 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
								>
									speech
								</button>
							) : null}
							<button
								type="button"
								onClick={() => onGlossaryOpenChange(true)}
								className="rounded-md px-2 py-1 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
							>
								glossary
							</button>
						</>
					) : null}
					<Button
						type="button"
						tone="secondary"
						size="icon-sm"
						onClick={togglePanel}
						aria-expanded={panelOpen}
						aria-controls={MOBILE_PANEL_ID}
						aria-keyshortcuts="\"
						aria-label={panelOpen ? "Hide control panel" : "Show control panel"}
					>
						{panelOpen ? (
							<PanelLeftClose className="size-3.5" aria-hidden />
						) : (
							<PanelLeftOpen className="size-3.5" aria-hidden />
						)}
					</Button>
				</div>
			</header>

			<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-3.5 pt-3 pb-3">
				{panelOpen ? (
					<BroadcastStatusLcd
						variant="bar"
						state={displayState}
						elapsedLabel={elapsedLabel}
						languageRoute={languageRoute}
						className="shrink-0"
					/>
				) : null}

				{notices}

				<CaptionColumnShell
					className="min-h-0 flex-1"
					languageCode={mobilePreviewLanguage}
					headerLabel={`preview · ${getCommonLanguageName(mobilePreviewLanguage)}`}
					headerAction={
						audienceLanguages.length > 0 ? (
							<LanguagePairPicker
								languages={audienceLanguages}
								pair={languagePair}
								onChange={onLanguageChange}
								size="sm"
								compact
								compactSeparator=" / "
								lowercaseCompact
								className="h-7"
							/>
						) : null
					}
				>
					<OperatorCaptionFeed
						operator={operatorCaptions}
						className="p-3.5"
						items={feedItems}
						speakersByBroadcast={speakersByBroadcast}
						languageCode={mobilePreviewLanguage}
						partialText={partialText}
						partialSpeakerLabel={partialSpeakerLabel}
						showPartial={Boolean(partialText)}
						partialPrefix="heard: "
						emptyMessage={captionEmptyMessage}
						animateEntries
						bottomAnchored
						fadeOlder
					/>
				</CaptionColumnShell>
			</div>

			{panelOpen ? (
				<div
					id={MOBILE_PANEL_ID}
					data-broadcast-panel
					className="shrink-0 space-y-2.5 border-t border-border border-r-0 px-3.5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
				>
					<MobileAudienceRow slug={slug} onOpenQr={onOpenQr} />
					<BroadcastMicRow
						deviceId={deviceId}
						onDeviceChange={onDeviceChange}
						audioDevices={audioDevices}
						locked={micLocked}
					/>
					<BroadcastPrimaryButton
						deviceId={deviceId}
						voiceState={voiceState}
						broadcastStatus={broadcastStatus}
						onRecordPress={onRecordPress}
						showShortcutHint={false}
					/>
				</div>
			) : (
				<div
					id={MOBILE_PANEL_ID}
					data-hardware-bar
					className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-3.5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
				>
					<BroadcastStatusPip
						state={displayState}
						elapsedLabel={elapsedLabel}
					/>
					<BroadcastPrimaryButton
						deviceId={deviceId}
						voiceState={voiceState}
						broadcastStatus={broadcastStatus}
						onRecordPress={onRecordPress}
						compact
						showShortcutHint={false}
					/>
				</div>
			)}
		</div>
	);
}

type BroadcastWorkspaceViewProps = {
	slug: string;
	title: string;
	description?: string;
	onTitleChange: (nextTitle: string) => void;
	onDescriptionChange: (nextDescription: string) => void;
	audienceLanguages: string[];
	isLive: boolean;
	isConnected: boolean;
	voiceState: BroadcastVoiceState;
	broadcastStatus?: BroadcastLifecycleStatus;
	broadcastStartedAt?: number | null;
	deviceId: string;
	onDeviceChange: (deviceId: string) => void;
	audioDevices: BroadcastAudioDevices;
	onRecordPress: () => void;
	languagePair: LanguagePair;
	onLanguageChange: (pair: LanguagePair) => void;
	feedItems: CaptionFeedItem[];
	speakersByBroadcast?: Record<string, BroadcastSpeakerState>;
	partialText?: string;
	partialSpeakerLabel?: string;
	operatorCaptions: ReturnType<typeof useSessionOperatorCommits>;
	glossaryCount: number;
	glossaryOpen: boolean;
	onGlossaryOpenChange: (open: boolean) => void;
	glossaryDialog?: ReactNode;
	speechSummary?: string;
	speechSettingsOpen?: boolean;
	onSpeechSettingsOpenChange?: (open: boolean) => void;
	speechSettingsDialog?: ReactNode;
	lostBroadcastNotice?: ReactNode;
	rejectedCapturesNotice?: ReactNode;
	stoppingBroadcastNotice?: ReactNode;
	stopConfirmOpen: boolean;
	onStopConfirmOpenChange: (open: boolean) => void;
	onConfirmStop: () => void;
	abandonConfirmOpen: boolean;
	onAbandonConfirmOpenChange: (open: boolean) => void;
	onConfirmAbandon: () => void;
	abandoningBroadcast: boolean;
};

function resolveBroadcastLanguages(
	audienceLanguages: readonly string[],
	languagePair: LanguagePair,
) {
	const defaultLanguage = audienceLanguages[0] ?? "en";
	const isDual = languagePair.length === 2 && audienceLanguages.length >= 2;

	const [lang1, lang2] = isDual
		? languagePair
		: [languagePair[0] ?? defaultLanguage, languagePair[0] ?? defaultLanguage];

	return {
		isDual,
		lang1,
		lang2,
		mobilePreviewLanguage: isDual ? lang2 : lang1,
	};
}

function BroadcastWorkspaceDialogs({
	qrOpen,
	onQrOpenChange,
	viewerUrl,
	glossaryDialog,
	speechSettingsDialog,
	stopConfirmOpen,
	onStopConfirmOpenChange,
	onConfirmStop,
	abandonConfirmOpen,
	onAbandonConfirmOpenChange,
	onConfirmAbandon,
	abandoningBroadcast,
}: {
	qrOpen: boolean;
	onQrOpenChange: (open: boolean) => void;
	viewerUrl: string;
	glossaryDialog?: ReactNode;
	speechSettingsDialog?: ReactNode;
	stopConfirmOpen: boolean;
	onStopConfirmOpenChange: (open: boolean) => void;
	onConfirmStop: () => void;
	abandonConfirmOpen: boolean;
	onAbandonConfirmOpenChange: (open: boolean) => void;
	onConfirmAbandon: () => void;
	abandoningBroadcast: boolean;
}) {
	return (
		<>
			<Dialog open={qrOpen} onOpenChange={onQrOpenChange} presentation="auto">
				<DialogContent width="xs">
					<DialogHeader>
						<DialogTitle>Viewer QR code</DialogTitle>
						<DialogDescription>
							Readers scan this to follow captions in their own language.
						</DialogDescription>
					</DialogHeader>
					<Display aspect="auto" label="Scan to follow">
						<div className="flex justify-center bg-white p-5">
							{qrOpen ? <LazyQRCode value={viewerUrl} size={180} /> : null}
						</div>
					</Display>
				</DialogContent>
			</Dialog>

			{glossaryDialog}
			{speechSettingsDialog}

			<ConfirmDialog
				open={stopConfirmOpen}
				onOpenChange={onStopConfirmOpenChange}
				title="Stop broadcasting?"
				description="Captions stop for everyone in the room. You can go live again from this page."
				cancelLabel="Keep going"
				confirmLabel="Stop"
				onConfirm={onConfirmStop}
			/>

			<ConfirmDialog
				open={abandonConfirmOpen}
				onOpenChange={(open) => {
					if (!abandoningBroadcast) onAbandonConfirmOpenChange(open);
				}}
				title="Abandon lost broadcast?"
				description="This seals the broadcast at the highest caption ordinal the server received. Any capture after that point cannot be recovered."
				cancelLabel="Keep broadcast"
				confirmLabel={abandoningBroadcast ? "Abandoning…" : "Abandon tail"}
				disabled={abandoningBroadcast}
				preventCloseOnConfirm
				onConfirm={onConfirmAbandon}
			/>
		</>
	);
}

export function BroadcastWorkspaceView({
	slug,
	title,
	description,
	onTitleChange,
	onDescriptionChange,
	audienceLanguages,
	isLive,
	isConnected,
	voiceState,
	broadcastStatus,
	broadcastStartedAt,
	deviceId,
	onDeviceChange,
	audioDevices,
	onRecordPress,
	languagePair,
	onLanguageChange,
	feedItems,
	speakersByBroadcast,
	partialText,
	partialSpeakerLabel,
	operatorCaptions,
	glossaryCount,
	glossaryOpen,
	onGlossaryOpenChange,
	glossaryDialog,
	speechSummary,
	speechSettingsOpen = false,
	onSpeechSettingsOpenChange,
	speechSettingsDialog,
	lostBroadcastNotice,
	rejectedCapturesNotice,
	stoppingBroadcastNotice,
	stopConfirmOpen,
	onStopConfirmOpenChange,
	onConfirmStop,
	abandonConfirmOpen,
	onAbandonConfirmOpenChange,
	onConfirmAbandon,
	abandoningBroadcast,
}: BroadcastWorkspaceViewProps) {
	const panelOpen = useSyncExternalStore(
		subscribePanelOpen,
		getStoredPanelOpen,
		getTrueSnapshot,
	);

	const panelHydrated = useSyncExternalStore(
		subscribeNoop,
		getTrueSnapshot,
		getFalseSnapshot,
	);

	const [qrOpen, setQrOpen] = useState(false);
	const [viewerUrl, setViewerUrl] = useState(`/view/${slug}`);

	useEffect(() => {
		setViewerUrl(getViewerUrl(slug));
	}, [slug]);

	const displayState = deriveBroadcastDisplayState({
		voiceState,
		broadcastStatus,
		isLive,
	});

	const elapsedSeconds = useBroadcastElapsedSeconds(
		broadcastStartedAt,
		displayState === "live",
	);

	const elapsedLabel = formatElapsedSeconds(elapsedSeconds);
	const languageRoute = formatLanguageRoute(audienceLanguages);
	const togglePanel = () => setStoredPanelOpen(!panelOpen);

	const anyDialogOpen = [
		stopConfirmOpen,
		abandonConfirmOpen,
		glossaryOpen,
		speechSettingsOpen,
		qrOpen,
	].some(Boolean);

	const isOverlayBlocked = () => anyDialogOpen || hasOpenOverlayInDom();

	useShortcut("space", onRecordPress, {
		when: () => !isOverlayBlocked(),
		description: "Start or stop live captions",
	});

	useShortcut("\\", togglePanel, {
		when: () => !isOverlayBlocked(),
		description: "Toggle control panel",
	});

	const { isDual, lang1, lang2, mobilePreviewLanguage } =
		resolveBroadcastLanguages(audienceLanguages, languagePair);

	const captionEmptyMessage = isConnected ? "Listening…" : "No captions yet";
	const micLocked = voiceState === "recording" || voiceState === "connecting";

	const hasNotices = [
		lostBroadcastNotice,
		rejectedCapturesNotice,
		stoppingBroadcastNotice,
	].some(Boolean);

	const notices = hasNotices ? (
		<div className="flex shrink-0 flex-col gap-3">
			{lostBroadcastNotice}
			{rejectedCapturesNotice}
			{stoppingBroadcastNotice}
		</div>
	) : null;

	return (
		<OperatorChrome>
			<main className="flex h-dvh flex-col overflow-hidden lg:flex-row">
				<aside
					id={BROADCAST_PANEL_ID}
					aria-label="Broadcast controls"
					data-broadcast-rail={panelHydrated ? "" : undefined}
					className={cn(
						"hidden h-full shrink-0 overflow-hidden lg:flex",
						panelOpen ? "w-[360px]" : "w-10",
					)}
				>
					{panelOpen ? (
						<BroadcastControlPanel
							slug={slug}
							title={title}
							description={description}
							onTitleChange={onTitleChange}
							onDescriptionChange={onDescriptionChange}
							isConnected={isConnected}
							displayState={displayState}
							elapsedLabel={elapsedLabel}
							languageRoute={languageRoute}
							deviceId={deviceId}
							onDeviceChange={onDeviceChange}
							audioDevices={audioDevices}
							voiceState={voiceState}
							broadcastStatus={broadcastStatus}
							onRecordPress={onRecordPress}
							glossaryCount={glossaryCount}
							onOpenGlossary={() => onGlossaryOpenChange(true)}
							speechSummary={speechSummary}
							onOpenSpeechSettings={
								onSpeechSettingsOpenChange
									? () => onSpeechSettingsOpenChange(true)
									: undefined
							}
							languagePair={languagePair}
							audienceLanguages={audienceLanguages}
							onLanguageChange={onLanguageChange}
							panelOpen={panelOpen}
							onTogglePanel={togglePanel}
						/>
					) : (
						<BroadcastCollapsedTab
							panelOpen={panelOpen}
							onTogglePanel={togglePanel}
						/>
					)}
				</aside>

				<section
					aria-label="Live captions"
					className="hidden min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex"
				>
					{!panelOpen ? (
						<div className="flex shrink-0 items-center justify-between gap-4 px-5 pt-3.5 pb-1 normal-case">
							<h1 className="min-w-0 truncate font-sans text-sm font-medium text-foreground">
								{title.trim() || "Untitled"}
							</h1>
							<BroadcastStatusPip
								state={displayState}
								elapsedLabel={elapsedLabel}
							/>
						</div>
					) : null}

					<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-hidden p-5">
						{notices}
						<DesktopBroadcastCaptions
							isDual={isDual}
							lang1={lang1}
							lang2={lang2}
							operatorCaptions={operatorCaptions}
							feedItems={feedItems}
							speakersByBroadcast={speakersByBroadcast}
							partialText={partialText}
							partialSpeakerLabel={partialSpeakerLabel}
							captionEmptyMessage={captionEmptyMessage}
						/>
					</div>
				</section>

				<MobileBroadcastLayout
					slug={slug}
					title={title}
					panelOpen={panelOpen}
					togglePanel={togglePanel}
					isConnected={isConnected}
					displayState={displayState}
					elapsedLabel={elapsedLabel}
					languageRoute={languageRoute}
					notices={notices}
					mobilePreviewLanguage={mobilePreviewLanguage}
					audienceLanguages={audienceLanguages}
					languagePair={languagePair}
					onLanguageChange={onLanguageChange}
					operatorCaptions={operatorCaptions}
					feedItems={feedItems}
					speakersByBroadcast={speakersByBroadcast}
					partialText={partialText}
					partialSpeakerLabel={partialSpeakerLabel}
					captionEmptyMessage={captionEmptyMessage}
					deviceId={deviceId}
					onDeviceChange={onDeviceChange}
					audioDevices={audioDevices}
					micLocked={micLocked}
					voiceState={voiceState}
					broadcastStatus={broadcastStatus}
					onRecordPress={onRecordPress}
					onGlossaryOpenChange={onGlossaryOpenChange}
					onSpeechSettingsOpenChange={onSpeechSettingsOpenChange}
					onOpenQr={() => setQrOpen(true)}
				/>

				<BroadcastWorkspaceDialogs
					qrOpen={qrOpen}
					onQrOpenChange={setQrOpen}
					viewerUrl={viewerUrl}
					glossaryDialog={glossaryDialog}
					speechSettingsDialog={speechSettingsDialog}
					stopConfirmOpen={stopConfirmOpen}
					onStopConfirmOpenChange={onStopConfirmOpenChange}
					onConfirmStop={onConfirmStop}
					abandonConfirmOpen={abandonConfirmOpen}
					onAbandonConfirmOpenChange={onAbandonConfirmOpenChange}
					onConfirmAbandon={onConfirmAbandon}
					abandoningBroadcast={abandoningBroadcast}
				/>
			</main>
		</OperatorChrome>
	);
}

function mergeBroadcastSpeakers(
	persistedSpeakers: BroadcastSpeakersMap | undefined,
	activeBroadcastId: Id<"broadcasts"> | null,
	liveSpeakerState: BroadcastSpeakerState,
): BroadcastSpeakersMap {
	const merged: BroadcastSpeakersMap = { ...persistedSpeakers };

	const hasLiveSpeakers =
		Object.keys(liveSpeakerState.aliases).length > 0 ||
		Object.keys(liveSpeakerState.names).length > 0;

	if (!activeBroadcastId || !hasLiveSpeakers) return merged;

	const existing = merged[activeBroadcastId];
	merged[activeBroadcastId] = {
		aliases: { ...existing?.aliases, ...liveSpeakerState.aliases },
		names: { ...existing?.names, ...liveSpeakerState.names },
	};

	return merged;
}

function downloadRejectedCaptures(
	rejectedCaptures: Parameters<typeof formatRejectedCaptures>[0],
) {
	const content = formatRejectedCaptures(rejectedCaptures);

	const url = URL.createObjectURL(
		new Blob([content], { type: "text/plain;charset=utf-8" }),
	);

	const link = document.createElement("a");
	link.href = url;
	link.download = `echo-rejected-captures-${new Date().toISOString().slice(0, 10)}.txt`;
	link.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function useBroadcastMicDevice(
	slug: string,
	audioDevices: BroadcastAudioDevices,
) {
	const [deviceId, setDeviceId] = useState("");
	const defaultDeviceId = audioDevices.devices[0]?.deviceId || "";

	useEffect(() => {
		if (audioDevices.loading || audioDevices.error) return;

		const preferredDeviceId = deviceId || getStoredMicDevice(slug) || "";

		const nextDeviceId = audioDevices.devices.some(
			(device) => device.deviceId === preferredDeviceId,
		)
			? preferredDeviceId
			: defaultDeviceId;

		if (nextDeviceId === deviceId) return;
		setDeviceId(nextDeviceId);
		setStoredMicDevice(slug, nextDeviceId);
	}, [
		audioDevices.devices,
		audioDevices.error,
		audioDevices.loading,
		defaultDeviceId,
		deviceId,
		slug,
	]);

	const handleDeviceChange = (nextDeviceId: string) => {
		setDeviceId(nextDeviceId);
		setStoredMicDevice(slug, nextDeviceId);
	};

	return { deviceId, handleDeviceChange };
}

function LostBroadcastNotice({
	onResume,
	onRequestAbandon,
	resumeDisabled,
	abandonDisabled,
}: {
	onResume: () => void;
	onRequestAbandon: () => void;
	resumeDisabled: boolean;
	abandonDisabled: boolean;
}) {
	return (
		<Alert
			tone="danger"
			className="shrink-0"
			title="Broadcast connection lost"
			action={
				<>
					<Button
						size="sm"
						tone="primary"
						onClick={onResume}
						disabled={resumeDisabled}
					>
						Resume
					</Button>
					<Button
						size="sm"
						tone="secondary"
						onClick={onRequestAbandon}
						disabled={abandonDisabled}
					>
						Abandon tail
					</Button>
				</>
			}
		>
			Resume to keep this Broadcast and its caption order, or abandon the
			unknown tail if no capture can be recovered.
		</Alert>
	);
}

function RejectedCapturesNotice({
	count,
	onExport,
	onDiscard,
}: {
	count: number;
	onExport: () => void;
	onDiscard: () => void;
}) {
	return (
		<Alert
			tone="warning"
			className="shrink-0"
			title={`${count} caption${count === 1 ? "" : "s"} not accepted`}
			action={
				<>
					<Button size="sm" tone="secondary" onClick={onExport}>
						Export
					</Button>
					<Button size="sm" tone="ghost" onClick={onDiscard}>
						Discard
					</Button>
				</>
			}
		>
			These captures are private to this browser tab. Export them before
			discarding if you need a record.
		</Alert>
	);
}

function useBroadcastSpeechConnectConfig({
	speechConfig,
	translationMappings,
	termsText,
	previousText,
}: {
	speechConfig: Parameters<typeof resolveSessionSpeechConfig>[0];
	translationMappings: readonly TranslationMapping[] | undefined;
	termsText: string;
	previousText: string | undefined;
}) {
	const resolvedSpeechConfig = useMemo(
		() => resolveSessionSpeechConfig(speechConfig),
		[speechConfig],
	);

	const { keyterms, overflowForLibrary } = useMemo(
		() => partitionGlossaryKeyterms(translationMappings),
		[translationMappings],
	);

	const keytermLibrary = useMemo(() => {
		const parsed = parseAndValidateKeytermLibrary(termsText);

		return buildSessionKeytermLibrary(
			parsed.ok ? parsed.terms : [],
			overflowForLibrary,
		);
	}, [termsText, overflowForLibrary]);

	const connectConfig = useMemo(
		() => ({
			speechConfig: resolvedSpeechConfig,
			keyterms,
			keytermLibrary,
			previousText,
		}),
		[resolvedSpeechConfig, keyterms, keytermLibrary, previousText],
	);

	return { resolvedSpeechConfig, keyterms, connectConfig };
}

function useBroadcastSessionData(slug: string) {
	const session = useQuery(api.sessions.getMineBySlug, { slug });
	const [cachedSessionId] = useState(() => getCachedSessionId(slug));

	const querySessionId =
		session === undefined ? cachedSessionId : (session?._id ?? undefined);

	const persistedSpeakers = useQuery(
		api.broadcasts.listSpeakersBySession,
		querySessionId ? { sessionId: querySessionId } : "skip",
	);

	const keytermLibraryDoc = useQuery(
		api.sessions.getKeytermLibrary,
		querySessionId ? { sessionId: querySessionId } : "skip",
	);

	return { session, querySessionId, persistedSpeakers, keytermLibraryDoc };
}

function useBroadcastRecordingControls({
	recording,
	deviceId,
	lostBroadcastId,
	sessionBroadcastId,
}: {
	recording: ReturnType<typeof useBroadcastRecording>;
	deviceId: string;
	lostBroadcastId: Id<"broadcasts"> | null;
	sessionBroadcastId: Id<"broadcasts"> | undefined;
}) {
	const [stopConfirmBroadcastId, setStopConfirmBroadcastId] =
		useState<Id<"broadcasts"> | null>(null);

	const [abandonConfirmBroadcastId, setAbandonConfirmBroadcastId] =
		useState<Id<"broadcasts"> | null>(null);

	const requestRecording = () => {
		if (recording.voiceState === "connecting") return;

		if (recording.isConnected && !lostBroadcastId) {
			setStopConfirmBroadcastId(
				recording.activeBroadcastId ?? sessionBroadcastId ?? null,
			);

			return;
		}

		if (!deviceId) {
			toast.error(
				lostBroadcastId
					? "Select a microphone before resuming."
					: "Select a microphone before going live.",
			);

			return;
		}

		void recording.run({ kind: "start" }).catch(ignorePresentedBroadcastError);
	};

	const confirmStop = () => {
		if (!stopConfirmBroadcastId) return;
		void recording
			.run({ kind: "stop", broadcastId: stopConfirmBroadcastId })
			.catch(ignorePresentedBroadcastError);
		setStopConfirmBroadcastId(null);
	};

	const confirmAbandon = async () => {
		if (!abandonConfirmBroadcastId) return;

		try {
			await recording.run({
				kind: "abandon",
				broadcastId: abandonConfirmBroadcastId,
			});
			setAbandonConfirmBroadcastId(null);
			toast.success("Lost broadcast abandoned.");
		} catch (error) {
			ignorePresentedBroadcastError(error);
		}
	};

	return {
		stopConfirmOpen: stopConfirmBroadcastId !== null,
		abandonConfirmOpen: abandonConfirmBroadcastId !== null,
		openAbandonConfirm: (broadcastId: Id<"broadcasts">) =>
			setAbandonConfirmBroadcastId(broadcastId),
		handleStopConfirmOpenChange: (open: boolean) => {
			if (!open) setStopConfirmBroadcastId(null);
		},
		handleAbandonConfirmOpenChange: (open: boolean) => {
			if (!open) setAbandonConfirmBroadcastId(null);
		},
		requestRecording,
		confirmStop,
		confirmAbandon,
	};
}

function buildBroadcastNotices({
	lostBroadcastId,
	onResume,
	onOpenAbandonConfirm,
	resumeDisabled,
	abandoningBroadcast,
	rejectedCaptures,
	onClearRejectedCaptures,
	broadcastStatus,
}: {
	lostBroadcastId: Id<"broadcasts"> | null;
	onResume: () => void;
	onOpenAbandonConfirm: (broadcastId: Id<"broadcasts">) => void;
	resumeDisabled: boolean;
	abandoningBroadcast: boolean;
	rejectedCaptures: Parameters<typeof formatRejectedCaptures>[0];
	onClearRejectedCaptures: () => void;
	broadcastStatus: BroadcastLifecycleStatus | undefined;
}) {
	return {
		lostBroadcastNotice: lostBroadcastId ? (
			<LostBroadcastNotice
				onResume={onResume}
				onRequestAbandon={() => onOpenAbandonConfirm(lostBroadcastId)}
				resumeDisabled={resumeDisabled}
				abandonDisabled={abandoningBroadcast}
			/>
		) : null,
		rejectedCapturesNotice:
			rejectedCaptures.length > 0 ? (
				<RejectedCapturesNotice
					count={rejectedCaptures.length}
					onExport={() => downloadRejectedCaptures(rejectedCaptures)}
					onDiscard={onClearRejectedCaptures}
				/>
			) : null,
		stoppingBroadcastNotice:
			broadcastStatus === "stopping" ? (
				<Alert tone="info" className="shrink-0" title="Finishing broadcast">
					Finishing captions from the previous broadcast…
				</Alert>
			) : null,
	};
}

export function BroadcastInterface({ slug }: { slug: string }) {
	const { session, querySessionId, persistedSpeakers, keytermLibraryDoc } =
		useBroadcastSessionData(slug);

	const updateTitle = useMutation(api.sessions.updateTitle);
	const updateDescription = useMutation(api.sessions.updateDescription);
	const audioDevices = useAudioDevices(toast.error);

	const { deviceId, handleDeviceChange } = useBroadcastMicDevice(
		slug,
		audioDevices,
	);

	const [localTitle, setLocalTitle] = useState<string | null>(null);
	const [localDescription, setLocalDescription] = useState<string | null>(null);
	const [glossaryOpen, setGlossaryOpen] = useState(false);
	const [speechSettingsOpen, setSpeechSettingsOpen] = useState(false);

	const audienceLanguages = session?.audienceLanguages ?? EMPTY_LANGUAGES;
	const broadcastStatus = session?.activeBroadcast?.status;

	const lostBroadcastId =
		broadcastStatus === "lost" ? (session?.activeBroadcast?._id ?? null) : null;

	const { languagePair, changeLanguagePair } = useLanguagePairPreference(
		slug,
		audienceLanguages,
		"operator",
	);

	const operatorCaptions = useSessionOperatorCommits(
		querySessionId,
		toast.error,
	);

	const { resolvedSpeechConfig, keyterms, connectConfig } =
		useBroadcastSpeechConnectConfig({
			speechConfig: session?.speechConfig,
			translationMappings: session?.translationMappings,
			termsText: keytermLibraryDoc?.termsText ?? "",
			previousText: operatorCaptions.commits.at(-1)?.sourceText,
		});

	const recording = useBroadcastRecording({
		sessionId: session?._id,
		deviceId,
		recoverableBroadcastId: lostBroadcastId,
		connectConfig,
		onError: toast.error,
		onWarning: toast.info,
	});

	const controls = useBroadcastRecordingControls({
		recording,
		deviceId,
		lostBroadcastId,
		sessionBroadcastId: session?.activeBroadcast?._id,
	});

	const speakersByBroadcast = useMemo(
		() =>
			mergeBroadcastSpeakers(
				persistedSpeakers,
				recording.activeBroadcastId,
				recording.liveSpeakerState,
			),
		[
			persistedSpeakers,
			recording.activeBroadcastId,
			recording.liveSpeakerState,
		],
	);

	const feedItems = useMemo(
		() =>
			operatorCommitsToFeedItems(
				mergeOperatorCommitProjections(
					operatorCaptions.commits,
					recording.optimisticCaptures,
				),
			),
		[operatorCaptions.commits, recording.optimisticCaptures],
	);

	if (session === undefined) {
		return <PageLoading message="Loading session…" />;
	}

	if (session === null) {
		return <SessionNotFound />;
	}

	const abandoningBroadcast = recording.pendingCommand === "abandon";
	const translationMappings: TranslationMapping[] = session.translationMappings;

	const notices = buildBroadcastNotices({
		lostBroadcastId,
		onResume: controls.requestRecording,
		onOpenAbandonConfirm: controls.openAbandonConfirm,
		resumeDisabled: recording.voiceState === "connecting" || !deviceId,
		abandoningBroadcast,
		rejectedCaptures: recording.rejectedCaptures,
		onClearRejectedCaptures: recording.clearRejectedCaptures,
		broadcastStatus,
	});

	return (
		<BroadcastWorkspaceView
			slug={slug}
			title={localTitle ?? session.title}
			description={localDescription ?? session.description}
			onTitleChange={(nextTitle) => {
				setLocalTitle(nextTitle);
				void updateTitle({ sessionId: session._id, title: nextTitle });
			}}
			onDescriptionChange={(nextDescription) => {
				setLocalDescription(nextDescription);
				void updateDescription({
					sessionId: session._id,
					description: nextDescription,
				});
			}}
			audienceLanguages={audienceLanguages}
			isLive={session.isLive}
			isConnected={recording.isConnected}
			voiceState={recording.voiceState}
			broadcastStatus={broadcastStatus}
			broadcastStartedAt={session.activeBroadcast?.startedAt ?? null}
			deviceId={deviceId}
			onDeviceChange={handleDeviceChange}
			audioDevices={audioDevices}
			onRecordPress={controls.requestRecording}
			languagePair={languagePair ?? [audienceLanguages[0] ?? "en"]}
			onLanguageChange={changeLanguagePair}
			feedItems={feedItems}
			speakersByBroadcast={speakersByBroadcast}
			partialText={recording.partialText}
			partialSpeakerLabel={recording.partialSpeakerLabel}
			operatorCaptions={operatorCaptions}
			glossaryCount={translationMappings.length}
			glossaryOpen={glossaryOpen}
			onGlossaryOpenChange={setGlossaryOpen}
			glossaryDialog={
				<BroadcastGlossaryPanel
					sessionId={session._id}
					initialMappings={translationMappings}
					initialRevisionId={session.translationMappingRevisionId}
					audienceCodes={audienceLanguages}
					trigger="none"
					open={glossaryOpen}
					onOpenChange={setGlossaryOpen}
				/>
			}
			speechSummary={formatSpeechConfigSummary(resolvedSpeechConfig)}
			speechSettingsOpen={speechSettingsOpen}
			onSpeechSettingsOpenChange={setSpeechSettingsOpen}
			speechSettingsDialog={
				<BroadcastSpeechSettingsDialog
					sessionId={session._id}
					initialConfig={session.speechConfig}
					glossaryKeytermCount={keyterms.length}
					isLive={recording.isConnected || session.isLive}
					open={speechSettingsOpen}
					onOpenChange={setSpeechSettingsOpen}
				/>
			}
			lostBroadcastNotice={notices.lostBroadcastNotice}
			rejectedCapturesNotice={notices.rejectedCapturesNotice}
			stoppingBroadcastNotice={notices.stoppingBroadcastNotice}
			stopConfirmOpen={controls.stopConfirmOpen}
			onStopConfirmOpenChange={controls.handleStopConfirmOpenChange}
			onConfirmStop={controls.confirmStop}
			abandonConfirmOpen={controls.abandonConfirmOpen}
			onAbandonConfirmOpenChange={controls.handleAbandonConfirmOpenChange}
			onConfirmAbandon={() => void controls.confirmAbandon()}
			abandoningBroadcast={abandoningBroadcast}
		/>
	);
}
