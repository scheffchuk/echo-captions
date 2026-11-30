import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { CaptionColumnShell, CaptionFeed } from "@/components/caption-feed";
import { LanguagePairPicker } from "@/components/language-pair-picker";
import { LiveBadge, PausedBadge } from "@/components/live-badge";
import {
	CaptionFeedSkeleton,
	PageLoading,
	SessionNotFound,
} from "@/components/loading-states";
import { Badge } from "@/components/ui/badge";
import { ButtonGroup } from "@/components/ui/button-group";
import { Card } from "@/components/ui/card";
import { Lcd } from "@/components/ui/lcd";
import { api } from "@/convex/_generated/api";
import { useLanguagePairPreference } from "@/hooks/use-language-pair-preference";
import {
	type PublicSessionSegment,
	useSessionCaptionFeed,
} from "@/hooks/use-session-caption-feed";
import { getCommonLanguageName } from "@/lib/languages";
import { getStoredTextSize, setStoredTextSize } from "@/lib/viewer-preferences";

export type PublicSessionView = NonNullable<
	FunctionReturnType<typeof api.sessions.getBySlug>
>;

const EMPTY_LANGUAGES: string[] = [];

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

	const [textScale, setTextScale] = useState(() => getStoredTextSize());

	const { languagePair, changeLanguagePair } = useLanguagePairPreference(
		slug,
		audienceLanguages,
		"viewer",
	);

	const { feedItems, status } = useSessionCaptionFeed(
		querySessionId,
		initialSegments,
	);

	const isDual =
		languagePair !== null &&
		languagePair.length === 2 &&
		audienceLanguages.length >= 2;

	const [lang1, lang2] = isDual
		? languagePair
		: [
				languagePair?.[0] ?? audienceLanguages[0],
				languagePair?.[0] ?? audienceLanguages[0],
			];

	const changeTextScale = (delta: number) => {
		setTextScale((current) => {
			const next = Math.min(1.4, Math.max(0.8, current + delta));
			setStoredTextSize(next);

			return next;
		});
	};

	const viewerState = !session
		? "loading"
		: session.isLive
			? "live"
			: feedItems.length === 0
				? "waiting"
				: "paused";

	if (session === undefined) {
		return <PageLoading message="Loading session…" />;
	}

	if (session === null) {
		return <SessionNotFound variant="audience" />;
	}

	const emptyMessage =
		viewerState === "live" ? "Listening…" : "No captions yet";

	const isLoadingFirstPage = status === "LoadingFirstPage";

	const captionColumn = (
		code: string,
		options?: { bare?: boolean; channelTag?: string },
	) => (
		<CaptionColumnShell
			key={code}
			className="min-h-0 flex-1"
			languageCode={code}
			showLabel={isDual}
			bare={options?.bare ?? !isDual}
			channelTag={options?.channelTag}
		>
			{isLoadingFirstPage ? (
				<CaptionFeedSkeleton className="p-4 sm:p-6" />
			) : (
				<CaptionFeed
					className="p-4 sm:p-6"
					items={feedItems}
					languageCode={code}
					textScale={textScale}
					loadingMore={status === "LoadingMore"}
					emptyMessage={emptyMessage}
					animateEntries
				/>
			)}
		</CaptionColumnShell>
	);

	return (
		<main className="viewer-light flex h-dvh flex-col bg-background text-foreground">
			<header
				data-hardware-bar
				className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4"
			>
				<div className="flex min-w-0 items-center gap-2.5">
					<span data-power-led aria-hidden />
					{session.title ? (
						<h1 className="min-w-0 truncate font-sans text-sm font-medium sm:text-base">
							{session.title}
						</h1>
					) : null}
					{viewerState === "live" ? <LiveBadge /> : null}
					{viewerState === "paused" ? <PausedBadge /> : null}
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{languagePair ? (
						<LanguagePairPicker
							languages={audienceLanguages}
							pair={languagePair}
							onChange={changeLanguagePair}
							size="sm"
							mode="audience"
						/>
					) : null}
					<ButtonGroup
						label="Text size"
						compact
						parts={[
							{
								label: "Decrease text size",
								content: "A−",
								onPress: () => changeTextScale(-0.1),
								repeat: true,
							},
							{
								label: "Increase text size",
								content: "A+",
								onPress: () => changeTextScale(0.1),
								repeat: true,
							},
						]}
					/>
				</div>
			</header>

			{viewerState === "waiting" ? (
				<div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-8">
					<Card title="Standby" className="w-full max-w-md">
						<div className="space-y-5">
							<Lcd tag="BROADCAST" size="sm">
								NOT STARTED YET
							</Lcd>
							<p className="sr-only">Not started yet</p>
							{audienceLanguages.length > 0 ? (
								<div className="space-y-2">
									<p data-kit="label" className="text-muted-foreground">
										Available languages
									</p>
									<div className="flex flex-wrap gap-2">
										{audienceLanguages.map((code) => (
											<Badge key={code} tone="info">
												{getCommonLanguageName(code)}
											</Badge>
										))}
									</div>
								</div>
							) : null}
							<p className="font-sans text-sm text-muted-foreground text-pretty">
								You&apos;ll see captions when the host goes live.
							</p>
						</div>
					</Card>
				</div>
			) : isDual ? (
				<div className="grid min-h-0 flex-1 grid-cols-1 gap-4 p-4 md:grid-cols-2">
					{captionColumn(lang1, { channelTag: "CH 01" })}
					{captionColumn(lang2, { channelTag: "CH 02" })}
				</div>
			) : (
				<div className="flex min-h-0 flex-1 flex-col">
					{captionColumn(lang1, { bare: true })}
				</div>
			)}
		</main>
	);
}
