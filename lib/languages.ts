import { COMMON_LANGUAGES, normalizeLanguageCode } from "@/shared/languages";

export type LanguagePair = [string] | [string, string];

const COMMON_LANGUAGE_NAMES = new Map<string, string>(
	COMMON_LANGUAGES.map((lang) => [lang.code, lang.name]),
);

const NATIVE_LANGUAGE_NAMES = new Map<string, string>([
	["en", "English"],
	["zh", "中文"],
	["ja", "日本語"],
	["ko", "한국어"],
	["es", "Español"],
	["fr", "Français"],
	["de", "Deutsch"],
	["it", "Italiano"],
	["pt", "Português"],
	["ru", "Русский"],
	["ar", "العربية"],
	["hi", "हिन्दी"],
	["bn", "বাংলা"],
	["pa", "ਪੰਜਾਬੀ"],
	["ur", "اردو"],
	["id", "Bahasa Indonesia"],
	["ms", "Bahasa Melayu"],
	["th", "ไทย"],
	["vi", "Tiếng Việt"],
	["tr", "Türkçe"],
	["fa", "فارسی"],
	["nl", "Nederlands"],
	["pl", "Polski"],
	["uk", "Українська"],
	["ro", "Română"],
	["el", "Ελληνικά"],
	["cs", "Čeština"],
	["sv", "Svenska"],
	["da", "Dansk"],
	["fi", "Suomi"],
	["no", "Norsk"],
	["he", "עברית"],
	["hu", "Magyar"],
	["tl", "Filipino"],
	["sw", "Kiswahili"],
	["ta", "தமிழ்"],
	["te", "తెలుగు"],
]);

export function getCommonLanguageName(code: string): string {
	return COMMON_LANGUAGE_NAMES.get(code) ?? code;
}

export function getNativeLanguageName(code: string): string {
	return NATIVE_LANGUAGE_NAMES.get(code) ?? getCommonLanguageName(code);
}

function matchBrowserLocale(
	navigatorLanguage: string,
	audienceLanguages: string[],
): string | undefined {
	const locale = normalizeLanguageCode(navigatorLanguage);

	if (!locale) return undefined;

	for (const code of audienceLanguages) {
		if (locale === code) {
			return code;
		}
	}
}

/** Single language for audience viewers (browser locale, else first). */
export function defaultAudienceLanguage(audienceLanguages: string[]): [string] {
	if (audienceLanguages.length === 0) {
		return ["en"];
	}

	const matched =
		typeof navigator !== "undefined"
			? matchBrowserLocale(navigator.language, audienceLanguages)
			: undefined;

	return [matched ?? audienceLanguages[0]];
}

/** Operator preview default: primary + a second language when available. */
export function defaultLanguagePair(audienceLanguages: string[]): LanguagePair {
	const [langA] = defaultAudienceLanguage(audienceLanguages);

	if (audienceLanguages.length <= 1) {
		return [langA];
	}

	const langB =
		audienceLanguages.find((code) => code !== langA) ?? audienceLanguages[1];

	return [langA, langB];
}

export function formatLanguagePairLabel(pair: [string, string]): string {
	return `${getCommonLanguageName(pair[0])} · ${getCommonLanguageName(pair[1])}`;
}

export function formatLanguagePairLabelCompact(pair: [string, string]): string {
	return `${pair[0].toUpperCase()} · ${pair[1].toUpperCase()}`;
}

export function formatLanguageLabelCompact(code: string): string {
	return code.toUpperCase();
}

export function segmentFontFamily(code: string) {
	return code === "en"
		? "var(--font-geist-sans), system-ui, sans-serif"
		: "var(--font-geist-sans), 'Noto Sans CJK SC', 'Noto Sans CJK JP', system-ui, sans-serif";
}
