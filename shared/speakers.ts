export type SpeakerAliases = Record<string, string>;

export type SpeakerNamesMap = Record<string, string>;

export type BroadcastSpeakerState = {
	aliases: SpeakerAliases;
	names: SpeakerNamesMap;
};

export type BroadcastSpeakersMap = Record<string, BroadcastSpeakerState>;

export type DiarizedWordLike = {
	text?: string;
	type?: string;
	speaker_id?: string | null;
};

export type DiarizedSpeakerTurn = {
	speakerId?: string;
	text: string;
	startChar: number;
	endChar: number;
};

export type CharacterSpanEntity = {
	text: string;
	entityType: string;
	startChar: number;
	endChar: number;
};

type RawSpeakerTurn = {
	speakerId: string;
	raw: string;
	rawStart: number;
};

/**
 * Resolves a speaker ID through any chained `speakers_merged` redirects.
 */
export function resolveCanonicalSpeakerId(
	speakerId: string | null | undefined,
	aliases: SpeakerAliases | undefined,
): string | undefined {
	if (!speakerId) return undefined;

	if (!aliases) return speakerId;

	let current = speakerId;
	const visited = new Set<string>();

	while (!visited.has(current)) {
		visited.add(current);
		const next = aliases[current];

		if (!next || next === current) break;
		current = next;
	}

	return current;
}

/**
 * Records a `speakers_merged` event (`fromSpeakerId` -> `toSpeakerId`) and
 * flattens existing aliases so chained merges stay O(1) to look up.
 */
export function applySpeakerMerge(
	aliases: SpeakerAliases,
	fromSpeakerId: string,
	toSpeakerId: string,
) {
	if (!fromSpeakerId || !toSpeakerId || fromSpeakerId === toSpeakerId) {
		return aliases;
	}

	const canonicalTarget =
		resolveCanonicalSpeakerId(toSpeakerId, aliases) ?? toSpeakerId;

	if (canonicalTarget === fromSpeakerId) {
		return aliases;
	}

	const next: SpeakerAliases = {};

	for (const [source, target] of Object.entries(aliases)) {
		next[source] = target === fromSpeakerId ? canonicalTarget : target;
	}

	next[fromSpeakerId] = canonicalTarget;

	return next;
}

/**
 * Formats a speaker ID for human-readable display using inferred names first,
 * falling back to 1-based "Speaker N" labels for Scribe's `speaker_0` IDs.
 */
export function formatSpeakerLabel(
	speakerId: string | null | undefined,
	aliases?: SpeakerAliases,
	names?: SpeakerNamesMap,
): string | undefined {
	const canonical = resolveCanonicalSpeakerId(speakerId, aliases);

	if (!canonical) return undefined;

	const inferred = names?.[canonical]?.trim();

	if (inferred) return inferred;

	const match = /^speaker_(\d+)$/i.exec(canonical);

	if (match?.[1] !== undefined) {
		const index = Number.parseInt(match[1], 10);

		if (Number.isSafeInteger(index) && index >= 0) {
			return `Speaker ${index + 1}`;
		}
	}

	return canonical;
}

/**
 * Selects the dominant speaker ID from a committed segment's diarized words.
 */
export function dominantSpeakerFromWords(
	words: readonly DiarizedWordLike[] | null | undefined,
	aliases?: SpeakerAliases,
): string | undefined {
	if (!words || words.length === 0) return undefined;

	const counts = new Map<string, number>();

	for (const word of words) {
		if (word.type && word.type !== "word") continue;
		const canonical = resolveCanonicalSpeakerId(word.speaker_id, aliases);

		if (!canonical) continue;
		counts.set(canonical, (counts.get(canonical) ?? 0) + 1);
	}

	let bestId: string | undefined;
	let bestCount = 0;

	for (const [id, count] of counts) {
		if (count > bestCount) {
			bestId = id;
			bestCount = count;
		}
	}

	return bestId;
}

/**
 * Selects the most recent active speaker ID from a partial transcript's draft words.
 */
export function latestSpeakerFromWords(
	words: readonly DiarizedWordLike[] | null | undefined,
	aliases?: SpeakerAliases,
): string | undefined {
	if (!words || words.length === 0) return undefined;

	for (let index = words.length - 1; index >= 0; index -= 1) {
		const word = words[index];

		if (!word) continue;

		if (word.type && word.type !== "word") continue;

		const canonical = resolveCanonicalSpeakerId(word.speaker_id, aliases);

		if (canonical) return canonical;
	}

	return undefined;
}

/**
 * Splits a diarized segment's word array into ordered single-speaker turns.
 *
 * When zero or one canonical speaker appears in the segment, preserves
 * `fallbackText` verbatim so punctuation and entity offsets remain exact.
 * When two or more canonical speakers talk within the same segment, groups
 * contiguous words by canonical speaker ID (respecting `aliases`) while
 * keeping spacing, audio events, and unattributed tokens attached to the
 * active turn.
 */
export function splitDiarizedWordsIntoTurns(
	words: readonly DiarizedWordLike[] | null | undefined,
	fallbackText: string,
	aliases?: SpeakerAliases,
): DiarizedSpeakerTurn[] {
	const trimmedFallback = fallbackText.trim();

	const leadingFallbackTrim =
		fallbackText.length - fallbackText.trimStart().length;

	if (!words || words.length === 0) {
		if (!trimmedFallback) return [];

		return [
			{
				text: trimmedFallback,
				startChar: leadingFallbackTrim,
				endChar: leadingFallbackTrim + trimmedFallback.length,
			},
		];
	}

	const distinctSpeakers = new Set<string>();

	for (const word of words) {
		if (word.type && word.type !== "word") continue;

		const canonical = resolveCanonicalSpeakerId(word.speaker_id, aliases);

		if (canonical) {
			distinctSpeakers.add(canonical);
		}
	}

	if (distinctSpeakers.size <= 1) {
		if (!trimmedFallback) return [];

		const singleSpeaker = distinctSpeakers.values().next().value;

		const singleTurn: DiarizedSpeakerTurn = {
			text: trimmedFallback,
			startChar: leadingFallbackTrim,
			endChar: leadingFallbackTrim + trimmedFallback.length,
		};

		if (singleSpeaker !== undefined) {
			singleTurn.speakerId = singleSpeaker;
		}

		return [singleTurn];
	}

	const rawTurns: RawSpeakerTurn[] = [];
	let cursor = 0;
	let leadingBuffer = "";
	let leadingStart = 0;

	for (const token of words) {
		const tokenText = token.text ?? "";
		const tokenStart = cursor;
		cursor += tokenText.length;

		if (!tokenText) continue;

		const isWord = !token.type || token.type === "word";

		const canonical = isWord
			? resolveCanonicalSpeakerId(token.speaker_id, aliases)
			: undefined;

		if (!canonical) {
			const current = rawTurns.at(-1);

			if (current) {
				current.raw += tokenText;
			} else {
				if (!leadingBuffer) {
					leadingStart = tokenStart;
				}

				leadingBuffer += tokenText;
			}

			continue;
		}

		const current = rawTurns.at(-1);

		if (current && current.speakerId === canonical) {
			current.raw += tokenText;
			continue;
		}

		if (rawTurns.length === 0 && leadingBuffer) {
			rawTurns.push({
				speakerId: canonical,
				raw: leadingBuffer + tokenText,
				rawStart: leadingStart,
			});
			leadingBuffer = "";
		} else {
			rawTurns.push({
				speakerId: canonical,
				raw: tokenText,
				rawStart: tokenStart,
			});
		}
	}

	const result: DiarizedSpeakerTurn[] = [];

	for (const turn of rawTurns) {
		const trimmed = turn.raw.trim();

		if (!trimmed) continue;

		const leadingTrim = turn.raw.length - turn.raw.trimStart().length;
		const startChar = turn.rawStart + leadingTrim;

		result.push({
			speakerId: turn.speakerId,
			text: trimmed,
			startChar,
			endChar: startChar + trimmed.length,
		});
	}

	if (result.length === 0 && trimmedFallback) {
		const fallbackTurn: DiarizedSpeakerTurn = {
			text: trimmedFallback,
			startChar: leadingFallbackTrim,
			endChar: leadingFallbackTrim + trimmedFallback.length,
		};

		const dominant = dominantSpeakerFromWords(words, aliases);

		if (dominant !== undefined) {
			fallbackTurn.speakerId = dominant;
		}

		return [fallbackTurn];
	}

	return result;
}

/**
 * Assigns segment-level detected entities to the split speaker turn(s) whose
 * character span contains them, rebasing `startChar`/`endChar` to each turn's
 * trimmed text.
 */
export function partitionEntitiesByTurns<T extends CharacterSpanEntity>(
	entities: readonly T[] | null | undefined,
	turns: readonly DiarizedSpeakerTurn[],
): T[][] {
	const buckets: T[][] = turns.map(() => []);

	if (!entities || entities.length === 0 || turns.length === 0) {
		return buckets;
	}

	if (turns.length === 1) {
		const onlyTurn = turns[0];
		const onlyBucket = buckets[0];

		if (!onlyTurn || !onlyBucket) return buckets;

		const maxEnd = onlyTurn.text.length;

		for (const entity of entities) {
			const startChar = Math.max(
				0,
				Math.min(maxEnd, entity.startChar - onlyTurn.startChar),
			);

			const endChar = Math.max(
				startChar,
				Math.min(maxEnd, entity.endChar - onlyTurn.startChar),
			);

			onlyBucket.push({
				...entity,
				startChar,
				endChar,
			});
		}

		return buckets;
	}

	for (const entity of entities) {
		let bestIndex = -1;
		let bestOverlap = 0;

		for (let index = 0; index < turns.length; index += 1) {
			const turn = turns[index];

			if (!turn) continue;

			const overlapStart = Math.max(entity.startChar, turn.startChar);
			const overlapEnd = Math.min(entity.endChar, turn.endChar);
			const overlap = overlapEnd - overlapStart;

			if (overlap > bestOverlap) {
				bestOverlap = overlap;
				bestIndex = index;
			}
		}

		if (bestIndex < 0) continue;

		const targetTurn = turns[bestIndex];
		const targetBucket = buckets[bestIndex];

		if (!targetTurn || !targetBucket) continue;

		const maxEnd = targetTurn.text.length;

		const startChar = Math.max(
			0,
			Math.min(maxEnd, entity.startChar - targetTurn.startChar),
		);

		const endChar = Math.max(
			startChar,
			Math.min(maxEnd, entity.endChar - targetTurn.startChar),
		);

		targetBucket.push({
			...entity,
			startChar,
			endChar,
		});
	}

	return buckets;
}
