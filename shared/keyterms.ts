import type { TranslationMapping } from "./translationMappings";

export const MAX_REALTIME_KEYTERMS = 100;

export const MAX_REALTIME_KEYTERMS_TOTAL_CHARS = 1_000;

export const MAX_KEYTERM_LIBRARY_TERMS = 10_000;

export const MAX_KEYTERM_LIBRARY_TERM_CHARS = 50;

/**
 * Stay comfortably under both ElevenLabs' 2 MB wire limit and Convex's 1 MB
 * single-document limit.
 */
export const MAX_KEYTERM_LIBRARY_BYTES = 750_000;

export type KeytermLibraryParseResult =
	| {
			ok: true;
			terms: string[];
			normalizedText: string;
	  }
	| {
			ok: false;
			code: "too_many_terms" | "term_too_long" | "library_too_large";
			message: string;
	  };

function unicodeLength(value: string): number {
	return Array.from(value).length;
}

function utf8ByteLength(value: string): number {
	return new TextEncoder().encode(value).byteLength;
}

/**
 * Extracts unique source terms from a session's glossary mappings and splits
 * them into:
 * - `keyterms`: fits ElevenLabs realtime `keyterms` limits (<=100 terms, <=1000 chars total)
 * - `overflowForLibrary`: remaining valid terms (<=50 chars) that can spill into
 *   Scribe v3 Live's `keyterm_library`.
 */
export function partitionGlossaryKeyterms(
	mappings: readonly TranslationMapping[] | undefined,
) {
	if (!mappings || mappings.length === 0) {
		return { keyterms: [], overflowForLibrary: [] };
	}

	const seen = new Set<string>();
	const keyterms: string[] = [];
	const overflowForLibrary: string[] = [];
	let totalChars = 0;

	for (const mapping of mappings) {
		const term = mapping.term.normalize("NFC").trim();

		if (!term) continue;

		const dedupeKey = term.toLocaleLowerCase();

		if (seen.has(dedupeKey)) continue;
		seen.add(dedupeKey);

		const termLength = unicodeLength(term);

		if (
			keyterms.length < MAX_REALTIME_KEYTERMS &&
			totalChars + termLength <= MAX_REALTIME_KEYTERMS_TOTAL_CHARS
		) {
			keyterms.push(term);
			totalChars += termLength;
		} else if (termLength <= MAX_KEYTERM_LIBRARY_TERM_CHARS) {
			overflowForLibrary.push(term);
		}
	}

	return { keyterms, overflowForLibrary };
}

/**
 * Parses and validates newline-separated (or comma-separated on single line)
 * domain vocabulary terms for Scribe v3 Live's `keyterm_library`.
 */
export function parseAndValidateKeytermLibrary(
	rawText: string,
): KeytermLibraryParseResult {
	const lines = rawText.split(/\r?\n/);
	const seen = new Set<string>();
	const terms: string[] = [];

	for (const line of lines) {
		const trimmed = line.normalize("NFC").trim();

		if (!trimmed) continue;

		if (unicodeLength(trimmed) > MAX_KEYTERM_LIBRARY_TERM_CHARS) {
			return {
				ok: false,
				code: "term_too_long",
				message: `Each vocabulary term must be ${MAX_KEYTERM_LIBRARY_TERM_CHARS} characters or fewer.`,
			};
		}

		const dedupeKey = trimmed.toLocaleLowerCase();

		if (seen.has(dedupeKey)) continue;
		seen.add(dedupeKey);

		if (terms.length >= MAX_KEYTERM_LIBRARY_TERMS) {
			return {
				ok: false,
				code: "too_many_terms",
				message: `At most ${MAX_KEYTERM_LIBRARY_TERMS.toLocaleString()} vocabulary terms are allowed.`,
			};
		}

		terms.push(trimmed);
	}

	const normalizedText = terms.join("\n");

	if (utf8ByteLength(normalizedText) > MAX_KEYTERM_LIBRARY_BYTES) {
		return {
			ok: false,
			code: "library_too_large",
			message: "Vocabulary list exceeds the maximum size.",
		};
	}

	return { ok: true, terms, normalizedText };
}

/**
 * Combines explicit keyterm library terms with any overflow glossary terms,
 * respecting ElevenLabs' 10,000-term / 50-char / byte limits.
 */
export function buildSessionKeytermLibrary(
	libraryTerms: readonly string[] | undefined,
	overflowGlossaryTerms: readonly string[] | undefined,
): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	let totalBytes = 0;

	const addTerm = (raw: string) => {
		const term = raw.normalize("NFC").trim();

		if (!term) return;

		if (unicodeLength(term) > MAX_KEYTERM_LIBRARY_TERM_CHARS) return;

		if (result.length >= MAX_KEYTERM_LIBRARY_TERMS) return;

		const dedupeKey = term.toLocaleLowerCase();

		if (seen.has(dedupeKey)) return;

		const bytes = utf8ByteLength(term) + 1;

		if (totalBytes + bytes > MAX_KEYTERM_LIBRARY_BYTES) return;

		seen.add(dedupeKey);
		result.push(term);
		totalBytes += bytes;
	};

	for (const term of libraryTerms ?? []) {
		addTerm(term);
	}

	for (const term of overflowGlossaryTerms ?? []) {
		addTerm(term);
	}

	return result;
}
