export function getViewerUrl(slug: string) {
	if (typeof window === "undefined") {
		return `/view/${slug}`;
	}

	return `${window.location.origin}/view/${slug}`;
}

export function formatViewerUrlDisplay(url: string): string {
	return url.replace(/^https?:\/\//, "");
}
