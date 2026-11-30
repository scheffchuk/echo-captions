import { Link } from "@tanstack/react-router";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { useMutation, useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { BroadcastControlBar } from "@/components/broadcast-control-bar";
import { BroadcastLiveExtras } from "@/components/broadcast-live-extras";
import {
	BroadcastSessionTools,
	BroadcastSetupHint,
} from "@/components/broadcast-session-tools";
import { CaptionColumnShell, CaptionFeed } from "@/components/caption-feed";
import { EditableHeader } from "@/components/editable-header";
import { ConnectingBadge, LiveBadge } from "@/components/live-badge";
import { PageLoading, SessionNotFound } from "@/components/loading-states";
import { OperatorCaptionFeed } from "@/components/operator-caption-feed";
import { OperatorChrome } from "@/components/operator-chrome";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatRejectedCaptures } from "@/hooks/broadcast-capture";
import { ignorePresentedBroadcastError } from "@/hooks/broadcast-model";
import { useBroadcastRecording } from "@/hooks/use-broadcast-recording";
import { useLanguagePairPreference } from "@/hooks/use-language-pair-preference";
import { useSessionOperatorCommits } from "@/hooks/use-session-operator-commits";
import {
	getStoredMicDevice,
	setStoredMicDevice,
} from "@/lib/broadcast-preferences";
import type { LanguagePair } from "@/lib/languages";
import {
	mergeOperatorCommitProjections,
	operatorCommitsToFeedItems,
} from "@/lib/operator-commit-feed";
import { getCachedSessionId } from "@/lib/session-id-cache";
import { cn } from "@/lib/utils";

const EMPTY_LANGUAGES: string[] = [];

export function BroadcastInterface({ slug }: { slug: string }) {
	const session = useQuery(api.sessions.getMineBySlug, { slug });
	const updateTitle = useMutation(api.sessions.updateTitle);
	const updateDescription = useMutation(api.sessions.updateDescription);

	const [cachedSessionId] = useState(() => getCachedSessionId(slug));

	const querySessionId =
		session === undefined ? cachedSessionId : (session?._id ?? undefined);

	const [deviceId, setDeviceId] = useState(
		() => getStoredMicDevice(slug) ?? "",
	);

	const [localTitle, setLocalTitle] = useState<string | null>(null);
	const [localDescription, setLocalDescription] = useState<string | null>(null);
	const [toolsOpen, setToolsOpen] = useState(false);

	const [stopConfirmBroadcastId, setStopConfirmBroadcastId] =
		useState<Id<"broadcasts"> | null>(null);

	const stopConfirmOpen = stopConfirmBroadcastId !== null;

	const [abandonConfirmBroadcastId, setAbandonConfirmBroadcastId] =
		useState<Id<"broadcasts"> | null>(null);

	const abandonConfirmOpen = abandonConfirmBroadcastId !== null;

	const audienceLanguages = session?.audienceLanguages ?? EMPTY_LANGUAGES;
	const defaultSourceLanguage = session?.spokenLanguages[0] ?? "en";
	const broadcastStatus = session?.activeBroadcast?.status;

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

	const isDual =
		languagePair !== null &&
		languagePair.length === 2 &&
		audienceLanguages.length >= 2;

	const [lang1, lang2] = isDual
		? languagePair
		: [
				languagePair?.[0] ?? audienceLanguages[0] ?? defaultSourceLanguage,
				languagePair?.[0] ?? audienceLanguages[0] ?? defaultSourceLanguage,
			];

	const showPartialInColumn = (code: string) =>
		!isDual || code === defaultSourceLanguage;

	const {
		isConnected,
		voiceState,
		partialText,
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
		onError: toast.error,
	});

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

	useShortcut("space", requestRecording, {
		when: () => !stopConfirmOpen && !abandonConfirmOpen && !toolsOpen,
		description: "Start or stop live captions",
	});

	const handleDeviceChange = (nextDeviceId: string) => {
		setDeviceId(nextDeviceId);
		setStoredMicDevice(slug, nextDeviceId);
	};

	const title = localTitle ?? session?.title ?? "Untitled";
	const description = localDescription ?? session?.description;

	const showSetupHint =
		!hasLostBroadcast &&
		broadcastStatus !== "stopping" &&
		!isConnected &&
		feedItems.length === 0 &&
		!partialText;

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

	const openSessionTools = () => setToolsOpen(true);

	const controlBarLanguagePair: LanguagePair = languagePair ?? [
		audienceLanguages[0] ?? defaultSourceLanguage,
	];

	const sessionToolsProps = session
		? {
				slug,
				sessionId: session._id,
				initialMappings: session.translationMappings,
				initialRevisionId: session.translationMappingRevisionId,
				audienceCodes: audienceLanguages,
				sheetOpen: toolsOpen,
				onSheetOpenChange: setToolsOpen,
			}
		: null;

	const captionEmptyMessage = isConnected ? "Listening…" : "No captions yet";

	const captionArea = showSetupHint ? (
		<BroadcastSetupHint onOpenSessionTools={openSessionTools} />
	) : isDual ? (
		<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden md:flex-row">
			<CaptionColumnShell
				className="min-h-0 flex-1"
				languageCode={lang1}
				channelTag="CH 01"
			>
				<OperatorCaptionFeed
					operator={operatorCaptions}
					className="p-4"
					items={feedItems}
					languageCode={lang1}
					partialText={partialText}
					showPartial={showPartialInColumn(lang1)}
					emptyMessage={captionEmptyMessage}
					animateEntries
				/>
			</CaptionColumnShell>
			<CaptionColumnShell
				className="min-h-0 flex-1"
				languageCode={lang2}
				channelTag="CH 02"
			>
				<CaptionFeed
					className="p-4"
					items={feedItems}
					languageCode={lang2}
					partialText={partialText}
					showPartial={showPartialInColumn(lang2)}
					emptyMessage={captionEmptyMessage}
					animateEntries
				/>
			</CaptionColumnShell>
		</div>
	) : (
		<CaptionColumnShell
			className="min-h-0 flex-1"
			languageCode={lang1}
			channelTag="CH 01"
		>
			<OperatorCaptionFeed
				operator={operatorCaptions}
				className="p-4"
				items={feedItems}
				languageCode={lang1}
				partialText={partialText}
				showPartial
				emptyMessage={captionEmptyMessage}
				animateEntries
			/>
		</CaptionColumnShell>
	);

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

	if (session === undefined) {
		return <PageLoading message="Loading session…" />;
	}

	if (session === null) {
		return <SessionNotFound />;
	}

	return (
		<OperatorChrome>
			<main className="flex h-dvh flex-col">
				<header data-hardware-bar className="shrink-0 px-4 py-2.5">
					<div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3">
						<Button tone="secondary" size="sm" render={<Link to="/" />}>
							<Icon name="prev" size={14} />
							Dashboard
						</Button>
						<div className="flex flex-wrap items-center justify-end gap-2">
							{!isConnected ? <SoundToggle /> : null}
							{voiceState === "connecting" && <ConnectingBadge />}
							{session.isLive && <LiveBadge />}
							{hasLostBroadcast ? (
								<Badge tone="danger">Broadcast lost</Badge>
							) : null}
							{isConnected && sessionToolsProps ? (
								<BroadcastLiveExtras
									slug={slug}
									sessionId={sessionToolsProps.sessionId}
									initialMappings={sessionToolsProps.initialMappings}
									initialRevisionId={sessionToolsProps.initialRevisionId}
									audienceCodes={sessionToolsProps.audienceCodes}
								/>
							) : null}
							{!isConnected && sessionToolsProps ? (
								<div className="lg:hidden">
									<BroadcastSessionTools {...sessionToolsProps} collapsed />
								</div>
							) : null}
						</div>
					</div>
				</header>

				<div className="mx-auto flex w-full max-w-7xl min-h-0 flex-1 flex-col p-4">
					<div className={cn("mb-4 shrink-0", isConnected && "mb-3")}>
						<EditableHeader
							title={title}
							description={description}
							onTitleChange={persistTitle}
							onDescriptionChange={persistDescription}
							disabled={isConnected}
							compact
						/>
					</div>

					<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
						<div
							className={cn(
								"flex min-h-0 flex-1 gap-6 overflow-hidden",
								isConnected ? "flex-col" : "flex-col lg:flex-row",
							)}
						>
							<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-hidden">
								{lostBroadcastNotice}
								{rejectedCapturesNotice}
								{stoppingBroadcastNotice}
								{captionArea}
							</div>

							{!isConnected && sessionToolsProps ? (
								<BroadcastSessionTools
									{...sessionToolsProps}
									collapsed={false}
									className="hidden lg:flex"
								/>
							) : null}
						</div>
					</div>

					<BroadcastControlBar
						className="mt-auto shrink-0 pt-4 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
						deviceId={deviceId}
						onDeviceChange={handleDeviceChange}
						voiceState={voiceState}
						broadcastStatus={broadcastStatus}
						onRecordPress={requestRecording}
						languagePair={controlBarLanguagePair}
						audienceLanguages={audienceLanguages}
						onLanguageChange={changeLanguagePair}
						onMicError={toast.error}
					/>
				</div>

				<AlertDialog
					open={stopConfirmOpen}
					onOpenChange={(open) => {
						if (!open) setStopConfirmBroadcastId(null);
					}}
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
							<AlertDialogAction tone="danger" onClick={confirmStop}>
								Stop
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
				<AlertDialog
					open={abandonConfirmOpen}
					onOpenChange={(open) => {
						if (!abandoningBroadcast && !open)
							setAbandonConfirmBroadcastId(null);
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
									void confirmAbandon();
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
