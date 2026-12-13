import { Link } from "@tanstack/react-router";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { useMutation, useQuery } from "convex/react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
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
	deriveBroadcastDisplayState,
	formatElapsedSeconds,
	formatLanguageRoute,
	useBroadcastElapsedSeconds,
} from "@/components/broadcast-status-pip";
import { CaptionColumnShell, CaptionFeed } from "@/components/caption-feed";
import { LanguagePairPicker } from "@/components/language-pair-picker";
import { LazyQRCode } from "@/components/lazy-qr-code";
import { PageLoading, SessionNotFound } from "@/components/loading-states";
import { OperatorCaptionFeed } from "@/components/operator-caption-feed";
import { OperatorChrome } from "@/components/operator-chrome";
import { MobileAudienceRow } from "@/components/share-panel";
import { SoundToggle } from "@/components/theme-toggle";
import { Alert } from "@/components/ui/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
} from "@/lib/broadcast-preferences";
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

function hasOpenOverlayInDom(): boolean {
	if (typeof document === "undefined") return false;

	return Boolean(
		document.querySelector(
			'[data-kit="popover"][data-open], [data-kit="popup"][data-open], [data-kit="dialog"][data-open], [role="dialog"], [role="alertdialog"], [role="menu"]',
		),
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
}: {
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
}) {
	const [panelOpen, setPanelOpen] = useState(true);
	const [panelHydrated, setPanelHydrated] = useState(false);
	const [qrOpen, setQrOpen] = useState(false);
	const [viewerUrl, setViewerUrl] = useState(`/view/${slug}`);
	const [localStartedAt, setLocalStartedAt] = useState<number | null>(null);

	useEffect(() => {
		setPanelOpen(getStoredPanelOpen());
		setPanelHydrated(true);
	}, []);

	useEffect(() => {
		setViewerUrl(getViewerUrl(slug));
	}, [slug]);

	const displayState = deriveBroadcastDisplayState({
		voiceState,
		broadcastStatus,
		isLive,
	});

	useEffect(() => {
		if (displayState !== "live") {
			setLocalStartedAt(null);

			return;
		}

		if (broadcastStartedAt !== null && broadcastStartedAt !== undefined) {
			setLocalStartedAt(null);

			return;
		}

		setLocalStartedAt((current) => current ?? Date.now());
	}, [broadcastStartedAt, displayState]);

	const effectiveStartedAt = broadcastStartedAt ?? localStartedAt;

	const elapsedSeconds = useBroadcastElapsedSeconds(
		effectiveStartedAt,
		displayState === "live",
	);

	const elapsedLabel = formatElapsedSeconds(elapsedSeconds);

	const languageRoute = formatLanguageRoute(audienceLanguages);

	const togglePanel = () => {
		setPanelOpen((current) => {
			const next = !current;
			setStoredPanelOpen(next);

			return next;
		});
	};

	const isOverlayBlocked = () =>
		stopConfirmOpen ||
		abandonConfirmOpen ||
		glossaryOpen ||
		speechSettingsOpen ||
		qrOpen ||
		hasOpenOverlayInDom();

	useShortcut("space", onRecordPress, {
		when: () => !isOverlayBlocked(),
		description: "Start or stop live captions",
	});

	useShortcut("\\", togglePanel, {
		when: () => !isOverlayBlocked(),
		description: "Toggle control panel",
	});

	const defaultLanguage = audienceLanguages[0] ?? "en";

	const isDual = languagePair.length === 2 && audienceLanguages.length >= 2;

	const [lang1, lang2] = isDual
		? languagePair
		: [languagePair[0] ?? defaultLanguage, languagePair[0] ?? defaultLanguage];

	const showPartialInColumn = (code: string) => !isDual || code === lang1;

	const captionEmptyMessage = isConnected ? "Listening…" : "No captions yet";

	const micLocked = voiceState === "recording" || voiceState === "connecting";

	const mobilePreviewLanguage = isDual ? lang2 : lang1;

	const notices =
		lostBroadcastNotice || rejectedCapturesNotice || stoppingBroadcastNotice ? (
			<div className="flex shrink-0 flex-col gap-3">
				{lostBroadcastNotice}
				{rejectedCapturesNotice}
				{stoppingBroadcastNotice}
			</div>
		) : null;

	const desktopCaptions = isDual ? (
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
					showPartial={showPartialInColumn(lang1)}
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
					showPartial={showPartialInColumn(lang2)}
					emptyMessage={captionEmptyMessage}
					animateEntries
					bottomAnchored
					fadeOlder
				/>
			</CaptionColumnShell>
		</div>
	) : (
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

	return (
		<OperatorChrome>
			<main className="flex h-dvh flex-col overflow-hidden lg:flex-row">
				{/* Desktop collapsible left control panel & 40px edge tab */}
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

				{/* Desktop right caption stage */}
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
						{desktopCaptions}
					</div>
				</section>

				{/* Mobile stacked layout (< lg) */}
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
								aria-label={
									panelOpen ? "Hide control panel" : "Show control panel"
								}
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
							<MobileAudienceRow slug={slug} onOpenQr={() => setQrOpen(true)} />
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

				{/* Mobile QR Dialog */}
				<Dialog open={qrOpen} onOpenChange={setQrOpen} presentation="auto">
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

				<AlertDialog
					open={stopConfirmOpen}
					onOpenChange={onStopConfirmOpenChange}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Stop broadcasting?</AlertDialogTitle>
							<AlertDialogDescription>
								Captions stop for everyone in the room. You can go live again
								from this page.
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel>Keep going</AlertDialogCancel>
							<AlertDialogAction tone="danger" onClick={onConfirmStop}>
								Stop
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>

				<AlertDialog
					open={abandonConfirmOpen}
					onOpenChange={(open) => {
						if (!abandoningBroadcast) onAbandonConfirmOpenChange(open);
					}}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Abandon lost broadcast?</AlertDialogTitle>
							<AlertDialogDescription>
								This seals the broadcast at the highest caption ordinal the
								server received. Any capture after that point cannot be
								recovered.
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel disabled={abandoningBroadcast}>
								Keep broadcast
							</AlertDialogCancel>
							<AlertDialogAction
								tone="danger"
								onClick={(event) => {
									event.preventDefault();
									onConfirmAbandon();
								}}
								disabled={abandoningBroadcast}
							>
								{abandoningBroadcast ? "Abandoning…" : "Abandon tail"}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			</main>
		</OperatorChrome>
	);
}

export function BroadcastInterface({ slug }: { slug: string }) {
	const session = useQuery(api.sessions.getMineBySlug, { slug });
	const updateTitle = useMutation(api.sessions.updateTitle);
	const updateDescription = useMutation(api.sessions.updateDescription);

	const [cachedSessionId] = useState(() => getCachedSessionId(slug));

	const querySessionId =
		session === undefined ? cachedSessionId : (session?._id ?? undefined);

	const [deviceId, setDeviceId] = useState("");
	const audioDevices = useAudioDevices(toast.error);

	const [localTitle, setLocalTitle] = useState<string | null>(null);
	const [localDescription, setLocalDescription] = useState<string | null>(null);
	const [glossaryOpen, setGlossaryOpen] = useState(false);
	const [speechSettingsOpen, setSpeechSettingsOpen] = useState(false);

	const persistedSpeakers = useQuery(
		api.broadcasts.listSpeakersBySession,
		querySessionId ? { sessionId: querySessionId } : "skip",
	);

	const keytermLibraryDoc = useQuery(
		api.sessions.getKeytermLibrary,
		querySessionId ? { sessionId: querySessionId } : "skip",
	);

	const [stopConfirmBroadcastId, setStopConfirmBroadcastId] =
		useState<Id<"broadcasts"> | null>(null);

	const stopConfirmOpen = stopConfirmBroadcastId !== null;

	const [abandonConfirmBroadcastId, setAbandonConfirmBroadcastId] =
		useState<Id<"broadcasts"> | null>(null);

	const abandonConfirmOpen = abandonConfirmBroadcastId !== null;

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

	const audienceLanguages = session?.audienceLanguages ?? EMPTY_LANGUAGES;
	const defaultLanguage = audienceLanguages[0] ?? "en";
	const broadcastStatus = session?.activeBroadcast?.status;
	const broadcastStartedAt = session?.activeBroadcast?.startedAt ?? null;

	const lostBroadcastId =
		broadcastStatus === "lost" ? session?.activeBroadcast?._id : null;

	const hasLostBroadcast =
		lostBroadcastId !== null && lostBroadcastId !== undefined;

	const { languagePair, changeLanguagePair } = useLanguagePairPreference(
		slug,
		audienceLanguages,
		"operator",
	);

	const operatorCaptions = useSessionOperatorCommits(
		querySessionId,
		toast.error,
	);

	const operatorCommits = operatorCaptions.commits;

	const resolvedSpeechConfig = useMemo(
		() => resolveSessionSpeechConfig(session?.speechConfig),
		[session?.speechConfig],
	);

	const { keyterms, overflowForLibrary } = useMemo(
		() => partitionGlossaryKeyterms(session?.translationMappings),
		[session?.translationMappings],
	);

	const keytermLibrary = useMemo(() => {
		const parsed = parseAndValidateKeytermLibrary(
			keytermLibraryDoc?.termsText ?? "",
		);

		return buildSessionKeytermLibrary(
			parsed.ok ? parsed.terms : [],
			overflowForLibrary,
		);
	}, [keytermLibraryDoc?.termsText, overflowForLibrary]);

	const latestSourceText = operatorCommits.at(-1)?.sourceText;

	const connectConfig = useMemo(
		() => ({
			speechConfig: resolvedSpeechConfig,
			keyterms,
			keytermLibrary,
			previousText: latestSourceText,
		}),
		[resolvedSpeechConfig, keyterms, keytermLibrary, latestSourceText],
	);

	const {
		isConnected,
		voiceState,
		partialText,
		partialSpeakerLabel,
		liveSpeakerState,
		run,
		pendingCommand,
		activeBroadcastId,
		optimisticCaptures,
		rejectedCaptures,
		clearRejectedCaptures,
	} = useBroadcastRecording({
		sessionId: session?._id,
		deviceId,
		recoverableBroadcastId: lostBroadcastId,
		connectConfig,
		onError: toast.error,
		onWarning: toast.info,
	});

	const speakersByBroadcast = useMemo(() => {
		const merged: BroadcastSpeakersMap = {
			...persistedSpeakers,
		};

		if (
			activeBroadcastId &&
			(Object.keys(liveSpeakerState.aliases).length > 0 ||
				Object.keys(liveSpeakerState.names).length > 0)
		) {
			const existing = merged[activeBroadcastId];
			merged[activeBroadcastId] = {
				aliases: {
					...existing?.aliases,
					...liveSpeakerState.aliases,
				},
				names: {
					...existing?.names,
					...liveSpeakerState.names,
				},
			};
		}

		return merged;
	}, [persistedSpeakers, activeBroadcastId, liveSpeakerState]);

	const abandoningBroadcast = pendingCommand === "abandon";

	const feedItems = useMemo(
		() =>
			operatorCommitsToFeedItems(
				mergeOperatorCommitProjections(operatorCommits, optimisticCaptures),
			),
		[operatorCommits, optimisticCaptures],
	);

	const requestRecording = () => {
		if (voiceState === "connecting") return;

		if (hasLostBroadcast) {
			if (!deviceId) {
				toast.error("Select a microphone before resuming.");

				return;
			}

			void run({ kind: "start" }).catch(ignorePresentedBroadcastError);

			return;
		}

		if (isConnected) {
			setStopConfirmBroadcastId(
				activeBroadcastId ?? session?.activeBroadcast?._id ?? null,
			);

			return;
		}

		if (!deviceId) {
			toast.error("Select a microphone before going live.");

			return;
		}

		void run({ kind: "start" }).catch(ignorePresentedBroadcastError);
	};

	const confirmStop = () => {
		if (!stopConfirmBroadcastId) return;
		void run({ kind: "stop", broadcastId: stopConfirmBroadcastId }).catch(
			ignorePresentedBroadcastError,
		);
		setStopConfirmBroadcastId(null);
	};

	const confirmAbandon = async () => {
		if (!abandonConfirmBroadcastId) return;

		try {
			await run({ kind: "abandon", broadcastId: abandonConfirmBroadcastId });
			setAbandonConfirmBroadcastId(null);
			toast.success("Lost broadcast abandoned.");
		} catch (error) {
			ignorePresentedBroadcastError(error);
		}
	};

	const exportRejectedCaptures = () => {
		const content = formatRejectedCaptures(rejectedCaptures);

		const url = URL.createObjectURL(
			new Blob([content], { type: "text/plain;charset=utf-8" }),
		);

		const link = document.createElement("a");
		link.href = url;
		link.download = `echo-rejected-captures-${new Date().toISOString().slice(0, 10)}.txt`;
		link.click();
		window.setTimeout(() => URL.revokeObjectURL(url), 0);
	};

	const handleDeviceChange = (nextDeviceId: string) => {
		setDeviceId(nextDeviceId);
		setStoredMicDevice(slug, nextDeviceId);
	};

	const title = localTitle ?? session?.title ?? "Untitled";
	const description = localDescription ?? session?.description;

	const persistTitle = async (nextTitle: string) => {
		setLocalTitle(nextTitle);

		if (session) {
			await updateTitle({ sessionId: session._id, title: nextTitle });
		}
	};

	const persistDescription = async (nextDescription: string) => {
		setLocalDescription(nextDescription);

		if (session) {
			await updateDescription({
				sessionId: session._id,
				description: nextDescription,
			});
		}
	};

	const resolvedLanguagePair: LanguagePair = languagePair ?? [defaultLanguage];

	const lostBroadcastNotice = hasLostBroadcast ? (
		<Alert
			tone="danger"
			className="shrink-0"
			title="Broadcast connection lost"
			action={
				<>
					<Button
						size="sm"
						tone="primary"
						onClick={requestRecording}
						disabled={voiceState === "connecting" || !deviceId}
					>
						Resume
					</Button>
					<Button
						size="sm"
						tone="secondary"
						onClick={() =>
							setAbandonConfirmBroadcastId(lostBroadcastId ?? null)
						}
						disabled={abandoningBroadcast}
					>
						Abandon tail
					</Button>
				</>
			}
		>
			Resume to keep this Broadcast and its caption order, or abandon the
			unknown tail if no capture can be recovered.
		</Alert>
	) : null;

	const rejectedCapturesNotice =
		rejectedCaptures.length > 0 ? (
			<Alert
				tone="warning"
				className="shrink-0"
				title={`${rejectedCaptures.length} caption${rejectedCaptures.length === 1 ? "" : "s"} not accepted`}
				action={
					<>
						<Button size="sm" tone="secondary" onClick={exportRejectedCaptures}>
							Export
						</Button>
						<Button size="sm" tone="ghost" onClick={clearRejectedCaptures}>
							Discard
						</Button>
					</>
				}
			>
				These captures are private to this browser tab. Export them before
				discarding if you need a record.
			</Alert>
		) : null;

	const stoppingBroadcastNotice =
		broadcastStatus === "stopping" ? (
			<Alert tone="info" className="shrink-0" title="Finishing broadcast">
				Finishing captions from the previous broadcast…
			</Alert>
		) : null;

	if (session === undefined) {
		return <PageLoading message="Loading session…" />;
	}

	if (session === null) {
		return <SessionNotFound />;
	}

	const translationMappings: TranslationMapping[] = session.translationMappings;

	const speechSummary = formatSpeechConfigSummary(resolvedSpeechConfig);

	return (
		<BroadcastWorkspaceView
			slug={slug}
			title={title}
			description={description}
			onTitleChange={persistTitle}
			onDescriptionChange={persistDescription}
			audienceLanguages={audienceLanguages}
			isLive={session.isLive}
			isConnected={isConnected}
			voiceState={voiceState}
			broadcastStatus={broadcastStatus}
			broadcastStartedAt={broadcastStartedAt}
			deviceId={deviceId}
			onDeviceChange={handleDeviceChange}
			audioDevices={audioDevices}
			onRecordPress={requestRecording}
			languagePair={resolvedLanguagePair}
			onLanguageChange={changeLanguagePair}
			feedItems={feedItems}
			speakersByBroadcast={speakersByBroadcast}
			partialText={partialText}
			partialSpeakerLabel={partialSpeakerLabel}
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
			speechSummary={speechSummary}
			speechSettingsOpen={speechSettingsOpen}
			onSpeechSettingsOpenChange={setSpeechSettingsOpen}
			speechSettingsDialog={
				<BroadcastSpeechSettingsDialog
					sessionId={session._id}
					initialConfig={session.speechConfig}
					glossaryKeytermCount={keyterms.length}
					isLive={isConnected || session.isLive}
					open={speechSettingsOpen}
					onOpenChange={setSpeechSettingsOpen}
				/>
			}
			lostBroadcastNotice={lostBroadcastNotice}
			rejectedCapturesNotice={rejectedCapturesNotice}
			stoppingBroadcastNotice={stoppingBroadcastNotice}
			stopConfirmOpen={stopConfirmOpen}
			onStopConfirmOpenChange={(open) => {
				if (!open) setStopConfirmBroadcastId(null);
			}}
			onConfirmStop={confirmStop}
			abandonConfirmOpen={abandonConfirmOpen}
			onAbandonConfirmOpenChange={(open) => {
				if (!open) setAbandonConfirmBroadcastId(null);
			}}
			onConfirmAbandon={() => void confirmAbandon()}
			abandoningBroadcast={abandoningBroadcast}
		/>
	);
}
