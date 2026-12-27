import {
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
} from "react";
import type { CaptionFeedItem } from "@/lib/caption-feed-items";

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

function createPinStore() {
	let pinned = true;
	const listeners = new Set<() => void>();

	return {
		subscribe(listener: () => void) {
			listeners.add(listener);

			return () => {
				listeners.delete(listener);
			};
		},
		getSnapshot() {
			return pinned;
		},
		setPinned(next: boolean) {
			if (pinned === next) return;
			pinned = next;

			for (const listener of listeners) {
				listener();
			}
		},
	};
}

const getTrueSnapshot = () => true;

export function useCaptionFeedScroll({
	items,
	loadingMore,
	languageCode,
	textScale,
	latestKey,
}: {
	items: CaptionFeedItem[];
	loadingMore: boolean;
	languageCode: string;
	textScale: number;
	latestKey: string;
}) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const pinStore = useMemo(() => createPinStore(), []);

	const pinnedToLatest = useSyncExternalStore(
		pinStore.subscribe,
		pinStore.getSnapshot,
		getTrueSnapshot,
	);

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

	const onMeasureLayout = useEffectEvent((currentItems: CaptionFeedItem[]) => {
		const scroll = scrollRef.current;

		if (!scroll) return;
		const previous = previousLayout.current;
		prependedHistory.current = Boolean(
			previous?.firstId &&
				previous.firstId !== currentItems[0]?.id &&
				currentItems.some((item) => item.id === previous.firstId),
		);

		if (previous && prependedHistory.current) {
			if (!restoreReaderAnchor())
				scroll.scrollTop = previous.top + scroll.scrollHeight - previous.height;
			pinStore.setPinned(false);
		} else if (!pinStore.getSnapshot()) {
			restoreReaderAnchor();
		}

		if (!pinStore.getSnapshot()) captureReaderAnchor();

		previousLayout.current = {
			firstId: currentItems[0]?.id,
			height: scroll.scrollHeight,
			top: scroll.scrollTop,
		};
	});

	useLayoutEffect(() => {
		void loadingMore;
		void languageCode;
		void textScale;
		onMeasureLayout(items);
	}, [items, loadingMore, languageCode, textScale]);

	const scrollToLatest = () => {
		const node = scrollRef.current;

		if (!node) return;
		node.scrollTop = node.scrollHeight;
	};

	const onScrollLatest = useEffectEvent(() => {
		if (!pinStore.getSnapshot() || prependedHistory.current) return;
		scrollToLatest();
	});

	useEffect(() => {
		void latestKey;
		void pinnedToLatest;
		onScrollLatest();
	}, [latestKey, pinnedToLatest]);

	const onContentResize = useEffectEvent(() => {
		const scroll = scrollRef.current;

		if (!scroll) return;

		if (!pinStore.getSnapshot()) {
			restoreReaderAnchor();

			return;
		}

		scroll.scrollTop = scroll.scrollHeight;
	});

	useEffect(() => {
		const content = contentRef.current;

		if (!content) return;

		const observer = new ResizeObserver(() => {
			onContentResize();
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

		pinStore.setPinned(nextPinned);
	};

	const jumpToLatest = () => {
		scrollToLatest();
		readerAnchor.current = null;
		pinStore.setPinned(true);
	};

	const snapshotLayoutForLoadOlder = () => {
		const scroll = scrollRef.current;

		if (scroll && previousLayout.current) {
			previousLayout.current.height = scroll.scrollHeight;
			previousLayout.current.top = scroll.scrollTop;
		}
	};

	return {
		scrollRef,
		contentRef,
		pinnedToLatest,
		handleScroll,
		jumpToLatest,
		snapshotLayoutForLoadOlder,
	};
}
