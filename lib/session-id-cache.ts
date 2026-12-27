import type { Id } from "@/convex/_generated/dataModel";

const STORAGE_PREFIX = "echo-session-id:";

const memoryCache = new Map<string, Id<"sessions">>();

export function getCachedSessionId(slug: string): Id<"sessions"> | undefined {
	const fromMemory = memoryCache.get(slug);

	if (fromMemory) return fromMemory;

	if (typeof window === "undefined") return undefined;

	try {
		const stored = window.sessionStorage.getItem(`${STORAGE_PREFIX}${slug}`);

		if (!stored) return undefined;

		const sessionId = stored as Id<"sessions">;
		memoryCache.set(slug, sessionId);

		return sessionId;
	} catch {
		return undefined;
	}
}

export function setCachedSessionId(slug: string, sessionId: Id<"sessions">) {
	memoryCache.set(slug, sessionId);

	if (typeof window === "undefined") return;

	try {
		window.sessionStorage.setItem(`${STORAGE_PREFIX}${slug}`, sessionId);
	} catch {}
}
