import { usePaginatedQuery } from "convex/react";
import { useMemo } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { segmentsToFeedItems } from "@/lib/caption-feed-items";
import type { FunctionReturnType } from "@/shared/convex-types";

export type PublicSessionSegment = FunctionReturnType<
	typeof api.segments.listBySession
>["page"][number];

export function useSessionCaptionFeed(
	sessionId: Id<"sessions"> | undefined,
	initialSegments?: readonly PublicSessionSegment[],
) {
	const { results, status } = usePaginatedQuery(
		api.segments.listBySession,
		sessionId ? { sessionId } : "skip",
		{ initialNumItems: 100 },
	);

	const activeResults =
		status === "LoadingFirstPage" && initialSegments !== undefined
			? initialSegments
			: results;

	const feedItems = useMemo(
		() => segmentsToFeedItems(activeResults),
		[activeResults],
	);

	return {
		feedItems,
		status:
			status === "LoadingFirstPage" && initialSegments !== undefined
				? ("Exhausted" as const)
				: status,
	};
}
