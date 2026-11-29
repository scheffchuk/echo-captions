import { ConvexError } from "convex/values";
import { Schema } from "effect";
import { normalizeLanguageCode } from "../../shared/languages";
import {
	canonicalizeTranslationMappings as canonicalizeMappingPolicy,
	type TranslationMapping,
} from "../../shared/translationMappings";

/** A provider returned a fixed mapping occurrence that cannot be trusted. */
export class MappingIntegrityError extends Schema.TaggedError<MappingIntegrityError>()(
	"MappingIntegrityError",
	{ message: Schema.String },
) {}

export type FixedTranslationSpan = {
	kind: "fixed";
	id: string;
	sourceText: string;
	replacement: string;
};

export type TranslationTextSpan = {
	kind: "text";
	text: string;
};

export type TranslationDocument = {
	targetLanguage: string;
	spans: Array<TranslationTextSpan | FixedTranslationSpan>;
	fixedSpans: FixedTranslationSpan[];
};

function folded(value: string): string {
	return value.toLowerCase();
}

/**
 * Return the canonical representation stored in a Mapping revision.
 * Blank rows are useful while editing in the browser and are discarded; a
 * partially filled row is rejected so it can never become an implicit rule.
 */
export function canonicalizeTranslationMappings(
	mappings: ReadonlyArray<TranslationMapping>,
	audienceLanguages: ReadonlyArray<string>,
): TranslationMapping[] {
	const result = canonicalizeMappingPolicy(mappings, audienceLanguages);

	if (!result.ok) {
		throw new ConvexError({
			code: "mapping_validation_error",
			message: result.issues.map((issue) => issue.message).join(" "),
		});
	}

	return result.mappings;
}

const LETTER_OR_NUMBER_RE = /^[\p{L}\p{N}]$/u;

const NO_WORD_SEPARATORS_RE =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

function isLetterOrNumber(value: string | undefined): boolean {
	return value !== undefined && LETTER_OR_NUMBER_RE.test(value);
}

// These scripts commonly write words without spaces. Boundary checks would
// make a valid phrase inside a larger sentence impossible to protect.
function hasNoWordSeparators(value: string): boolean {
	return NO_WORD_SEPARATORS_RE.test(value);
}

type FoldedSourceIndex = {
	characters: string[];
	foldedText: string;
	foldedOffsets: number[];
	isOneToOne: boolean;
};

function buildFoldedSourceIndex(normalizedSource: string): FoldedSourceIndex {
	const characters = Array.from(normalizedSource);
	const foldedOffsets: number[] = [];
	let foldedText = "";
	let isOneToOne = true;

	for (let index = 0; index < characters.length; index += 1) {
		foldedOffsets.push(foldedText.length);
		const foldedChar = folded(characters[index] ?? "");

		if (foldedChar.length !== 1) isOneToOne = false;
		foldedText += foldedChar;
	}

	foldedOffsets.push(foldedText.length);

	return { characters, foldedText, foldedOffsets, isOneToOne };
}

function findCodePointAtFoldedOffset(
	index: FoldedSourceIndex,
	offset: number,
): number {
	if (index.isOneToOne) {
		return offset >= 0 && offset <= index.characters.length ? offset : -1;
	}

	const offsets = index.foldedOffsets;
	let low = 0;
	let high = offsets.length - 1;

	while (low <= high) {
		const mid = (low + high) >>> 1;
		const value = offsets[mid] ?? -1;

		if (value === offset) return mid;

		if (value < offset) {
			low = mid + 1;
		} else {
			high = mid - 1;
		}
	}

	return -1;
}

type Candidate = {
	start: number;
	end: number;
	termLength: number;
	mappingIndex: number;
	mapping: TranslationMapping;
};

function findCandidates(
	sourceIndex: FoldedSourceIndex,
	mapping: TranslationMapping,
	mappingIndex: number,
): Candidate[] {
	const foldedTerm = folded(mapping.term);

	if (foldedTerm.length === 0) return [];
	const foldedSource = sourceIndex.foldedText;

	if (foldedTerm.length > foldedSource.length) return [];

	const termLength = Array.from(mapping.term).length;
	const boundaryBased = !hasNoWordSeparators(mapping.term);
	const candidates: Candidate[] = [];
	const maxStart = foldedSource.length - foldedTerm.length;
	let searchFrom = 0;

	while (searchFrom <= maxStart) {
		const matchOffset = foldedSource.indexOf(foldedTerm, searchFrom);

		if (matchOffset === -1) break;
		searchFrom = matchOffset + 1;

		const start = findCodePointAtFoldedOffset(sourceIndex, matchOffset);

		if (start === -1) continue;

		const end = findCodePointAtFoldedOffset(
			sourceIndex,
			matchOffset + foldedTerm.length,
		);

		if (end === -1) continue;

		if (
			boundaryBased &&
			(isLetterOrNumber(sourceIndex.characters[start - 1]) ||
				isLetterOrNumber(sourceIndex.characters[end]))
		) {
			continue;
		}

		candidates.push({
			start,
			end,
			termLength,
			mappingIndex,
			mapping,
		});
	}

	return candidates;
}

function overlaps(left: Candidate, right: Candidate): boolean {
	return left.start < right.end && right.start < left.end;
}

function selectMatches(
	sourceIndex: FoldedSourceIndex,
	mappings: ReadonlyArray<TranslationMapping>,
): Candidate[] {
	const candidates: Candidate[] = [];

	for (
		let mappingIndex = 0;
		mappingIndex < mappings.length;
		mappingIndex += 1
	) {
		const mapping = mappings[mappingIndex];

		if (!mapping) continue;
		const found = findCandidates(sourceIndex, mapping, mappingIndex);

		for (const candidate of found) {
			candidates.push(candidate);
		}
	}

	if (candidates.length <= 1) return candidates;

	// Longest-first gives an overlapping span ownership of the source text.
	// Start and mapping order make equal-length choices deterministic.
	candidates.sort(
		(left, right) =>
			right.termLength - left.termLength ||
			left.start - right.start ||
			left.mappingIndex - right.mappingIndex,
	);

	const selected: Candidate[] = [];

	for (const candidate of candidates) {
		if (selected.some((other) => overlaps(candidate, other))) continue;
		selected.push(candidate);
	}

	return selected.sort(
		(left, right) => left.start - right.start || left.end - right.end,
	);
}

export function translationDocuments(
	sourceText: string,
	mappings: ReadonlyArray<TranslationMapping>,
	targetLanguages: ReadonlyArray<string>,
): TranslationDocument[] {
	const normalizedSource = sourceText.normalize("NFC");

	if (mappings.length === 0) {
		return targetLanguages.map((rawTargetLanguage) => ({
			targetLanguage: normalizeLanguageCode(rawTargetLanguage),
			spans: [{ kind: "text" as const, text: normalizedSource }],
			fixedSpans: [],
		}));
	}

	const mappingsByLanguage = new Map<string, TranslationMapping[]>();

	for (const mapping of mappings) {
		const normalizedLanguage = normalizeLanguageCode(mapping.targetLanguage);
		const bucket = mappingsByLanguage.get(normalizedLanguage);

		if (bucket) {
			bucket.push(mapping);
		} else {
			mappingsByLanguage.set(normalizedLanguage, [mapping]);
		}
	}

	let sourceIndex: FoldedSourceIndex | null = null;

	return targetLanguages.map((rawTargetLanguage) => {
		const targetLanguage = normalizeLanguageCode(rawTargetLanguage);
		const targetMappings = mappingsByLanguage.get(targetLanguage);

		if (!targetMappings || targetMappings.length === 0) {
			return {
				targetLanguage,
				spans: [{ kind: "text" as const, text: normalizedSource }],
				fixedSpans: [],
			};
		}

		sourceIndex ??= buildFoldedSourceIndex(normalizedSource);
		const matches = selectMatches(sourceIndex, targetMappings);

		if (matches.length === 0) {
			return {
				targetLanguage,
				spans: [{ kind: "text" as const, text: normalizedSource }],
				fixedSpans: [],
			};
		}

		const sourceCharacters = sourceIndex.characters;
		const spans: Array<TranslationTextSpan | FixedTranslationSpan> = [];
		const fixedSpans: FixedTranslationSpan[] = [];
		let previousEnd = 0;

		for (const [occurrenceIndex, match] of matches.entries()) {
			const before = sourceCharacters.slice(previousEnd, match.start).join("");

			if (before) {
				spans.push({ kind: "text", text: before });
			}

			const fixed: FixedTranslationSpan = {
				kind: "fixed",
				id: `mapping-${match.mappingIndex}-occurrence-${occurrenceIndex}`,
				sourceText: sourceCharacters.slice(match.start, match.end).join(""),
				replacement: match.mapping.translation,
			};

			spans.push(fixed);
			fixedSpans.push(fixed);
			previousEnd = match.end;
		}

		const after = sourceCharacters.slice(previousEnd).join("");

		if (after) {
			spans.push({ kind: "text", text: after });
		}

		return {
			targetLanguage,
			spans,
			fixedSpans,
		};
	});
}
