import { Predicate } from "effect";
import {
	defaultAudienceLanguage,
	defaultLanguagePair,
	type LanguagePair,
} from "@/lib/languages";

const LANGUAGE_PAIR_PREFIX = "echo-viewer-langs:";

const TEXT_SIZE_KEY = "echo-viewer-text-size";

const HIGH_CONTRAST_KEY = "echo-viewer-high-contrast";

export const VIEWER_TEXT_SIZE_STEPS = [0.7, 1.0, 1.4, 2.0] as const;

export type ViewerTextSizeStep = (typeof VIEWER_TEXT_SIZE_STEPS)[number];

export const VIEWER_TEXT_SIZE_MIN = VIEWER_TEXT_SIZE_STEPS[0];

export const VIEWER_TEXT_SIZE_MAX =
	VIEWER_TEXT_SIZE_STEPS[VIEWER_TEXT_SIZE_STEPS.length - 1];

function isNonEmptyString(value: unknown): value is string {
	return Predicate.isString(value) && value.length > 0;
}

function parseLanguagePair(stored: string): LanguagePair | null {
	let parsed: unknown;

	try {
		parsed = JSON.parse(stored);
	} catch {
		return null;
	}

	if (!Array.isArray(parsed)) return null;

	if (parsed.length === 1) {
		const [first] = parsed;

		return isNonEmptyString(first) ? [first] : null;
	}

	if (parsed.length === 2) {
		const [first, second] = parsed;

		return isNonEmptyString(first) &&
			isNonEmptyString(second) &&
			first !== second
			? [first, second]
			: null;
	}

	return null;
}

function parseTextSize(stored: string): number | null {
	const trimmed = stored.trim();

	if (trimmed.length === 0) return null;
	const value = Number(trimmed);

	if (
		!Number.isFinite(value) ||
		value < VIEWER_TEXT_SIZE_MIN ||
		value > VIEWER_TEXT_SIZE_MAX
	) {
		return null;
	}

	return value;
}

export function nearestViewerTextSizeStep(value: number): ViewerTextSizeStep {
	let closest: ViewerTextSizeStep = VIEWER_TEXT_SIZE_STEPS[1];
	let minDelta = Number.POSITIVE_INFINITY;

	for (const step of VIEWER_TEXT_SIZE_STEPS) {
		const delta = Math.abs(value - step);

		if (delta < minDelta) {
			minDelta = delta;
			closest = step;
		}
	}

	return closest;
}

function removeStoredLanguagePair(slug: string) {
	if (typeof window === "undefined") return;
	localStorage.removeItem(`${LANGUAGE_PAIR_PREFIX}${slug}`);
}

export function getStoredLanguagePair(slug: string): LanguagePair | null {
	if (typeof window === "undefined") return null;
	const key = `${LANGUAGE_PAIR_PREFIX}${slug}`;
	const stored = localStorage.getItem(key);

	if (stored === null) return null;

	const decoded = parseLanguagePair(stored);

	if (decoded) {
		return decoded;
	}

	localStorage.removeItem(key);

	return null;
}

export function setStoredLanguagePair(slug: string, pair: LanguagePair) {
	localStorage.setItem(`${LANGUAGE_PAIR_PREFIX}${slug}`, JSON.stringify(pair));
}

export function isLanguagePairAvailable(
	pair: LanguagePair,
	audienceLanguages: readonly string[],
): boolean {
	const available = new Set(audienceLanguages);

	return (
		pair.every((code) => available.has(code)) &&
		(pair.length === 1 || pair[0] !== pair[1])
	);
}

function storedPairForAudience(
	slug: string,
	audienceLanguages: readonly string[],
): LanguagePair | null {
	const stored = getStoredLanguagePair(slug);

	if (!stored) return null;

	if (isLanguagePairAvailable(stored, audienceLanguages)) return stored;
	removeStoredLanguagePair(slug);

	return null;
}

/** Audience viewer: stored preference, else single browser-matched language. */
export function resolveViewerLanguagePair(
	slug: string,
	audienceLanguages: string[],
): LanguagePair {
	return (
		storedPairForAudience(slug, audienceLanguages) ??
		defaultAudienceLanguage(audienceLanguages)
	);
}

/** Broadcast / operator: stored preference, else primary + second language. */
export function resolveLanguagePair(
	slug: string,
	audienceLanguages: string[],
): LanguagePair {
	return (
		storedPairForAudience(slug, audienceLanguages) ??
		defaultLanguagePair(audienceLanguages)
	);
}

export function getStoredTextSize(): number {
	if (typeof window === "undefined") return 1;
	const stored = localStorage.getItem(TEXT_SIZE_KEY);

	if (stored === null) return 1;

	const decoded = parseTextSize(stored);

	if (decoded !== null) return decoded;
	localStorage.removeItem(TEXT_SIZE_KEY);

	return 1;
}

const preferenceListeners = new Set<() => void>();

function notifyPreferenceListeners() {
	for (const listener of preferenceListeners) {
		listener();
	}
}

export function subscribeViewerPreferences(listener: () => void): () => void {
	preferenceListeners.add(listener);

	if (typeof window === "undefined") {
		return () => {
			preferenceListeners.delete(listener);
		};
	}

	const onStorage = (event: StorageEvent) => {
		if (
			event.key === null ||
			event.key === TEXT_SIZE_KEY ||
			event.key === HIGH_CONTRAST_KEY
		) {
			listener();
		}
	};

	window.addEventListener("storage", onStorage);

	return () => {
		preferenceListeners.delete(listener);
		window.removeEventListener("storage", onStorage);
	};
}

export function setStoredTextSize(size: number) {
	if (typeof window === "undefined") return;
	localStorage.setItem(TEXT_SIZE_KEY, String(size));
	notifyPreferenceListeners();
}

export function getStoredHighContrast(): boolean {
	if (typeof window === "undefined") return false;
	const stored = localStorage.getItem(HIGH_CONTRAST_KEY);

	if (stored === null) return false;

	if (stored === "true") return true;

	if (stored === "false") return false;

	localStorage.removeItem(HIGH_CONTRAST_KEY);

	return false;
}

export function setStoredHighContrast(enabled: boolean) {
	if (typeof window === "undefined") return;
	localStorage.setItem(HIGH_CONTRAST_KEY, enabled ? "true" : "false");
	notifyPreferenceListeners();
}
