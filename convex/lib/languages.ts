import { ConvexError } from "convex/values";
import {
	fromScribeCode,
	isValidLanguageCode,
	normalizeLanguageCode,
} from "../../shared/languages";

export function normalizeLanguageList(codes: string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];

	for (const raw of codes) {
		const code = normalizeLanguageCode(raw);

		if (!code || seen.has(code)) continue;
		seen.add(code);
		result.push(code);
	}

	return result;
}

export function computeTranslationTargets(
	audienceLanguages: string[],
	sourceLanguage: string,
): string[] {
	const source = normalizeLanguageCode(sourceLanguage);

	return audienceLanguages.filter((lang) => lang !== source);
}

export function resolveSourceLanguage(
	detected: string | undefined,
	fallbackLanguage?: string,
): string {
	const fallback = fallbackLanguage
		? normalizeLanguageCode(fallbackLanguage)
		: "en";

	if (!detected?.trim()) return fallback;

	return fromScribeCode(detected) ?? normalizeLanguageCode(detected);
}

export function validateAudienceLanguages(audienceLanguages: string[]) {
	const normalized = normalizeLanguageList(audienceLanguages);

	if (normalized.length < 1) {
		throw new ConvexError({
			code: "invalid_language",
			message: "Add at least one caption language",
		});
	}

	for (const code of normalized) {
		if (!isValidLanguageCode(code)) {
			throw new ConvexError({
				code: "invalid_language",
				message: `Unsupported language code: ${code}`,
			});
		}
	}

	return normalized;
}
