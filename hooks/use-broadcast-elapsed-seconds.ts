import { useMemo, useSyncExternalStore } from "react";

const getZeroSnapshot = () => 0;

function createElapsedStore(
	startedAt: number | null | undefined,
	isRunning: boolean,
) {
	let elapsed =
		isRunning && startedAt != null
			? Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
			: 0;

	let effectiveStartedAt = startedAt ?? null;

	return {
		subscribe(onStoreChange: () => void) {
			if (!isRunning) return () => {};

			const anchor = effectiveStartedAt ?? Date.now();
			effectiveStartedAt = anchor;

			const update = () => {
				const next = Math.max(0, Math.floor((Date.now() - anchor) / 1000));

				if (next !== elapsed) {
					elapsed = next;
					onStoreChange();
				}
			};

			const intervalId = window.setInterval(update, 1000);

			return () => window.clearInterval(intervalId);
		},
		getSnapshot() {
			return elapsed;
		},
	};
}

export function useBroadcastElapsedSeconds(
	startedAt: number | null | undefined,
	isRunning: boolean,
): number {
	const store = useMemo(
		() => createElapsedStore(startedAt, isRunning),
		[startedAt, isRunning],
	);

	return useSyncExternalStore(
		store.subscribe,
		store.getSnapshot,
		getZeroSnapshot,
	);
}
