import { useSyncExternalStore } from "react";
import { getViewerUrl } from "@/lib/viewer-url";

const subscribeNoop = () => () => {};

export function useResolvedViewerUrl(slug: string): string {
	return useSyncExternalStore(
		subscribeNoop,
		() => getViewerUrl(slug),
		() => `/view/${slug}`,
	);
}
