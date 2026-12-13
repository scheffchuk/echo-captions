import {
	memo,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { CaptionFeedItem } from "@/lib/caption-feed-items";
import { getCommonLanguageName, segmentFontFamily } from "@/lib/languages";
import { getSegmentDisplay } from "@/lib/segment-display";
import { cn } from "@/lib/utils";
import {
	type BroadcastSpeakerState,
	formatSpeakerLabel,
} from "@/shared/speakers";

function captionFontSize(textScale: number) {
	return `calc(var(--text-caption) * ${textScale})`;
}

const CaptionLine = memo(function CaptionLine({
	text,
	pending,
	muted = false,
	languageCode,
	textScale,
	animate,
}: {
	text: string;
	pending: boolean;
	muted?: boolean;
	languageCode: string;
	textScale: number;
	animate?: boolean;
}) {
	return (
		<p
			className={cn(
				"font-normal leading-relaxed",
				pending
					? "text-muted-foreground caption-pending"
					: muted
						? "text-muted-foreground"
						: "text-caption-foreground",
				animate &&
					"animate-in fade-in slide-in-from-bottom-1 duration-300 motion-reduce:animate-none",
			)}
			style={{
				fontSize: captionFontSize(textScale),
				fontFamily: segmentFontFamily(languageCode),
			}}
		>
			{text}
		</p>
	);
});

function escapeAttrValue(value: string): string {
	return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function findFirstVisibleRow(
	rows: NodeListOf<HTMLElement>,
	viewportTop: number,
): HTMLElement | undefined {
	let low = 0;
	let high = rows.length - 1;
	let found: HTMLElement | undefined;

	while (low <= high) {
		const mid = (low + high) >>> 1;
		const candidate = rows[mid];

		if (!candidate) break;

		if (candidate.getBoundingClientRect().bottom > viewportTop) {
			found = candidate;
			high = mid - 1;
		} else {
			low = mid + 1;
		}
	}

	return found;
}

export function CaptionFeed({
	items,
	languageCode,
	speakersByBroadcast,
	partialText,
	partialSpeakerLabel,
	showPartial = false,
	partialPrefix,
	textScale = 1,
	loadingMore = false,
	emptyMessage,
	animateEntries = false,
	bottomAnchored = false,
	fadeOlder = false,
	className,
	jumpButtonClassName,
	renderItemActions,
	onLoadOlder,
	canLoadOlder = false,
}: {
	items: CaptionFeedItem[];
	languageCode: string;
	speakersByBroadcast?: Record<string, BroadcastSpeakerState>;
	partialText?: string;
	partialSpeakerLabel?: string;
	showPartial?: boolean;
	partialPrefix?: string;
	textScale?: number;
	loadingMore?: boolean;
	emptyMessage?: string;
	animateEntries?: boolean;
	bottomAnchored?: boolean;
	fadeOlder?: boolean;
	className?: string;
	jumpButtonClassName?: string;
	renderItemActions?: (commitId: string) => ReactNode;
	onLoadOlder?: () => void;
	canLoadOlder?: boolean;
}) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const [pinnedToLatest, setPinnedToLatest] = useState(true);
	const pinnedToLatestRef = useRef(pinnedToLatest);
	pinnedToLatestRef.current = pinnedToLatest;

	const previousLayout = useRef<{
		firstId: string | undefined;
		height: number;
		top: number;
	} | null>(null);

	const prependedHistory = useRef(false);
	const readerAnchor = useRef<{ id: string; offset: number } | null>(null);

	const captureReaderAnchor = () => {
		const scroll = scrollRef.current;

		if (!scroll) return;
		const top = scroll.getBoundingClientRect().top;
		const rows = scroll.querySelectorAll<HTMLElement>("[data-caption-id]");
		const row = findFirstVisibleRow(rows, top);

		readerAnchor.current = row?.dataset.captionId
			? {
					id: row.dataset.captionId,
					offset: row.getBoundingClientRect().top - top,
				}
			: null;
	};

	const restoreReaderAnchor = () => {
		const scroll = scrollRef.current;
		const anchor = readerAnchor.current;

		if (!scroll || !anchor) return false;

		const row = scroll.querySelector<HTMLElement>(
			`[data-caption-id="${escapeAttrValue(anchor.id)}"]`,
		);

		if (!row) return false;
		scroll.scrollTop +=
			row.getBoundingClientRect().top -
			scroll.getBoundingClientRect().top -
			anchor.offset;

		return true;
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: layout inputs trigger measurement; anchor functions read only refs
	useLayoutEffect(() => {
		const scroll = scrollRef.current;

		if (!scroll) return;
		const previous = previousLayout.current;
		prependedHistory.current = Boolean(
			previous?.firstId &&
				previous.firstId !== items[0]?.id &&
				items.some((item) => item.id === previous.firstId),
		);

		if (previous && prependedHistory.current) {
			if (!restoreReaderAnchor())
				scroll.scrollTop = previous.top + scroll.scrollHeight - previous.height;
			pinnedToLatestRef.current = false;
			setPinnedToLatest(false);
		} else if (!pinnedToLatestRef.current) {
			restoreReaderAnchor();
		}

		if (!pinnedToLatestRef.current) captureReaderAnchor();

		previousLayout.current = {
			firstId: items[0]?.id,
			height: scroll.scrollHeight,
			top: scroll.scrollTop,
		};
	}, [items, loadingMore, languageCode, textScale]);

	const lastItem = items.at(-1);

	const lastDisplayText = lastItem
		? getSegmentDisplay(lastItem.segment, languageCode).text
		: "";

	const latestKey = [
		items.length,
		lastItem?.id ?? "",
		lastDisplayText,
		showPartial ? (partialText ?? "") : "",
	].join("\0");

	const hasContent =
		items.length > 0 || (showPartial && partialText) || loadingMore;

	const scrollToLatest = () => {
		const node = scrollRef.current;

		if (!node) return;
		node.scrollTop = node.scrollHeight;
	};

	// latestKey fingerprints content growth (partials, new lines, translations)
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-scroll when content key changes
	useEffect(() => {
		if (!pinnedToLatest || prependedHistory.current) return;
		scrollToLatest();
	}, [latestKey, pinnedToLatest]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: observer uses stable refs
	useEffect(() => {
		const content = contentRef.current;
		const scroll = scrollRef.current;

		if (!content || !scroll) return;

		const observer = new ResizeObserver(() => {
			if (!pinnedToLatestRef.current) {
				restoreReaderAnchor();

				return;
			}

			scroll.scrollTop = scroll.scrollHeight;
		});

		observer.observe(content);

		return () => observer.disconnect();
	}, []);

	const handleScroll = () => {
		const node = scrollRef.current;

		if (!node) return;

		if (previousLayout.current) previousLayout.current.top = node.scrollTop;

		const distanceFromBottom =
			node.scrollHeight - node.clientHeight - node.scrollTop;

		const nextPinned = distanceFromBottom < 48;

		if (!nextPinned) {
			captureReaderAnchor();
		} else {
			readerAnchor.current = null;
		}

		if (nextPinned !== pinnedToLatestRef.current) {
			pinnedToLatestRef.current = nextPinned;
			setPinnedToLatest(nextPinned);
		}
	};

	const jumpToLatest = () => {
		scrollToLatest();
		pinnedToLatestRef.current = true;
		readerAnchor.current = null;
		setPinnedToLatest(true);
	};

	const resolveItemSpeaker = (item: CaptionFeedItem): string | undefined => {
		if (!item.segment.speakerId) return undefined;

		const state = item.segment.broadcastId
			? speakersByBroadcast?.[item.segment.broadcastId]
			: undefined;

		return formatSpeakerLabel(
			item.segment.speakerId,
			state?.aliases,
			state?.names,
		);
	};

	const lastResolvedSpeaker = lastItem
		? resolveItemSpeaker(lastItem)
		: undefined;

	return (
		<div className="relative flex min-h-0 flex-1 flex-col">
			<div
				ref={scrollRef}
				onScroll={handleScroll}
				className={cn(
					"flex min-h-0 flex-1 flex-col overflow-y-auto [overflow-anchor:none]",
					className,
				)}
			>
				<div
					ref={contentRef}
					className={cn("flex flex-col gap-4", bottomAnchored && "mt-auto")}
				>
					{onLoadOlder && (canLoadOlder || loadingMore) ? (
						<Button
							type="button"
							tone="secondary"
							size="sm"
							className="self-center"
							disabled={loadingMore}
							aria-label="Load older captions"
							onClick={() => {
								const scroll = scrollRef.current;

								if (scroll && previousLayout.current) {
									previousLayout.current.height = scroll.scrollHeight;
									previousLayout.current.top = scroll.scrollTop;
								}

								onLoadOlder();
							}}
						>
							{loadingMore ? "Loading older captions…" : "Load older captions"}
						</Button>
					) : null}
					{!hasContent && emptyMessage ? (
						<p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
							{emptyMessage}
						</p>
					) : null}
					{loadingMore && !onLoadOlder ? (
						<p className="text-label text-center text-muted-foreground">
							Loading more…
						</p>
					) : null}
					{items.map((item, index) => {
						const display = getSegmentDisplay(item.segment, languageCode);
						const speakerLabel = resolveItemSpeaker(item);
						const previousItem = index > 0 ? items[index - 1] : undefined;

						const previousSpeakerLabel = previousItem
							? resolveItemSpeaker(previousItem)
							: undefined;

						const showSpeakerHeader =
							speakerLabel !== undefined &&
							speakerLabel !== previousSpeakerLabel;

						return (
							<div
								key={item.id}
								data-caption-id={item.id}
								className="caption-row"
							>
								{showSpeakerHeader ? (
									<p
										data-caption-speaker
										className="mb-0.5 font-mono text-[11px] font-medium tracking-wide text-muted-foreground"
									>
										{speakerLabel}
									</p>
								) : null}
								<CaptionLine
									text={display.text}
									pending={display.pending}
									muted={fadeOlder && index < items.length - 1}
									languageCode={languageCode}
									textScale={textScale}
									animate={animateEntries && index === items.length - 1}
								/>
								{renderItemActions?.(item.id)}
							</div>
						);
					})}
					{showPartial && partialText ? (
						<div>
							{partialSpeakerLabel &&
							partialSpeakerLabel !== lastResolvedSpeaker ? (
								<p
									data-caption-speaker
									className="mb-0.5 font-mono text-[11px] font-medium tracking-wide text-muted-foreground"
								>
									{partialSpeakerLabel}
								</p>
							) : null}
							<p
								className={cn(
									"font-normal text-muted-foreground caption-pending leading-relaxed",
									(fadeOlder || partialPrefix) && "italic",
								)}
								style={{
									fontSize: captionFontSize(textScale),
									fontFamily: segmentFontFamily(languageCode),
								}}
							>
								{partialPrefix
									? `${partialPrefix}“${partialText}”`
									: partialText}
							</p>
						</div>
					) : null}
				</div>
			</div>
			{!pinnedToLatest && hasContent ? (
				<div
					className={cn(
						"pointer-events-none absolute inset-x-0 bottom-4 flex justify-center",
						jumpButtonClassName,
					)}
				>
					<Button
						type="button"
						round
						tone="secondary"
						className="pointer-events-auto"
						onClick={jumpToLatest}
						aria-label="Jump to latest"
					>
						<Icon name="chevron-down" size={16} />
					</Button>
				</div>
			) : null}
		</div>
	);
}

export function CaptionColumnShell({
	languageCode,
	children,
	className,
	showLabel = true,
	bare = false,
	roleHint,
	headerLabel,
	headerAction,
}: {
	languageCode: string;
	children: React.ReactNode;
	className?: string;
	showLabel?: boolean;
	/** Edge-to-edge caption surface without card chrome. */
	bare?: boolean;
	roleHint?: string;
	headerLabel?: string;
	headerAction?: React.ReactNode;
}) {
	const labelText = headerLabel ?? getCommonLanguageName(languageCode);

	return (
		<div
			data-caption-bay={bare ? undefined : ""}
			className={cn(
				"flex min-h-0 h-full flex-col overflow-hidden",
				bare && "bg-background",
				className,
			)}
		>
			{showLabel ? (
				<div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card/70 px-4 py-2">
					<p data-kit="label" className="min-w-0 truncate text-foreground">
						<span>{labelText}</span>
						{roleHint ? (
							<span className="text-muted-foreground"> · {roleHint}</span>
						) : null}
					</p>
					{headerAction ? <div className="shrink-0">{headerAction}</div> : null}
				</div>
			) : null}
			{children}
		</div>
	);
}
