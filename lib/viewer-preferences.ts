import { Predicate } from "effect";
import {
	defaultAudienceLanguage,
	defaultLanguagePair,
	type LanguagePair,
} from "@/lib/languages";

const LANGUAGE_PAIR_PREFIX = "echo-viewer-langs:";

const TEXT_SIZE_KEY = "echo-viewer-text-size";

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

	if (!Number.isFinite(value) || value < 0.8 || value > 1.4) return null;

	return value;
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
	return (
		pair.every((code) => audienceLanguages.includes(code)) &&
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

export function setStoredTextSize(size: number) {
	localStorage.setItem(TEXT_SIZE_KEY, String(size));
}
