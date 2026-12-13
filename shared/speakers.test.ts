import { describe, expect, it } from "vitest";
import {
	applySpeakerMerge,
	dominantSpeakerFromWords,
	formatSpeakerLabel,
	latestSpeakerFromWords,
	partitionEntitiesByTurns,
	resolveCanonicalSpeakerId,
	splitDiarizedWordsIntoTurns,
} from "@/shared/speakers";

describe("speaker diarization helpers", () => {
	it("chains speakers_merged events in receive order", () => {
		let aliases = {};
		aliases = applySpeakerMerge(aliases, "speaker_2", "speaker_1");
		aliases = applySpeakerMerge(aliases, "speaker_1", "speaker_0");

		expect(resolveCanonicalSpeakerId("speaker_2", aliases)).toBe("speaker_0");
		expect(resolveCanonicalSpeakerId("speaker_1", aliases)).toBe("speaker_0");
		expect(resolveCanonicalSpeakerId("speaker_0", aliases)).toBe("speaker_0");
	});

	it("formats inferred speaker names and falls back to 1-based Speaker labels", () => {
		const aliases = applySpeakerMerge({}, "speaker_1", "speaker_0");

		expect(formatSpeakerLabel("speaker_0", aliases, {})).toBe("Speaker 1");
		expect(
			formatSpeakerLabel("speaker_1", aliases, { speaker_0: "Dana Kim" }),
		).toBe("Dana Kim");
		expect(formatSpeakerLabel(null, aliases, {})).toBeUndefined();
	});

	it("picks the dominant speaker from diarized words and latest speaker from partial words", () => {
		const aliases = applySpeakerMerge({}, "speaker_2", "speaker_0");

		const words = [
			{ text: "Hello", type: "word", speaker_id: "speaker_1" },
			{ text: " ", type: "spacing", speaker_id: "speaker_1" },
			{ text: "welcome", type: "word", speaker_id: "speaker_2" },
			{ text: "everyone", type: "word", speaker_id: "speaker_0" },
		];

		expect(dominantSpeakerFromWords(words, aliases)).toBe("speaker_0");
		expect(latestSpeakerFromWords(words, aliases)).toBe("speaker_0");
		expect(
			latestSpeakerFromWords(
				[
					{ text: "Hi", type: "word", speaker_id: "speaker_1" },
					{ text: "there", type: "word", speaker_id: null },
				],
				aliases,
			),
		).toBe("speaker_1");
	});

	it("keeps a single-speaker segment intact using fallbackText", () => {
		const turns = splitDiarizedWordsIntoTurns(
			[
				{ text: "Hello", type: "word", speaker_id: "speaker_0" },
				{ text: " ", type: "spacing", speaker_id: "speaker_0" },
				{ text: "world.", type: "word", speaker_id: null },
			],
			"Hello world.",
		);

		expect(turns).toEqual([
			{
				speakerId: "speaker_0",
				text: "Hello world.",
				startChar: 0,
				endChar: 12,
			},
		]);
	});

	it("splits alternating speakers within one segment into ordered turns", () => {
		const words = [
			{ text: "Hello", type: "word", speaker_id: "speaker_0" },
			{ text: " ", type: "spacing", speaker_id: "speaker_0" },
			{ text: "everyone.", type: "word", speaker_id: "speaker_0" },
			{ text: " ", type: "spacing", speaker_id: "speaker_0" },
			{ text: "Thanks", type: "word", speaker_id: "speaker_1" },
			{ text: " ", type: "spacing", speaker_id: "speaker_1" },
			{ text: "for", type: "word", speaker_id: "speaker_1" },
			{ text: " ", type: "spacing", speaker_id: "speaker_1" },
			{ text: "having", type: "word", speaker_id: "speaker_1" },
			{ text: " ", type: "spacing", speaker_id: "speaker_1" },
			{ text: "me!", type: "word", speaker_id: "speaker_1" },
			{ text: " ", type: "spacing", speaker_id: "speaker_1" },
			{ text: "Glad", type: "word", speaker_id: "speaker_0" },
			{ text: " ", type: "spacing", speaker_id: "speaker_0" },
			{ text: "you're", type: "word", speaker_id: "speaker_0" },
			{ text: " ", type: "spacing", speaker_id: "speaker_0" },
			{ text: "here.", type: "word", speaker_id: "speaker_0" },
		];

		const turns = splitDiarizedWordsIntoTurns(
			words,
			"Hello everyone. Thanks for having me! Glad you're here.",
		);

		expect(turns).toEqual([
			{
				speakerId: "speaker_0",
				text: "Hello everyone.",
				startChar: 0,
				endChar: 15,
			},
			{
				speakerId: "speaker_1",
				text: "Thanks for having me!",
				startChar: 16,
				endChar: 37,
			},
			{
				speakerId: "speaker_0",
				text: "Glad you're here.",
				startChar: 38,
				endChar: 55,
			},
		]);
	});

	it("respects speaker aliases and keeps unattributed/audio-event tokens attached", () => {
		const aliases = applySpeakerMerge({}, "speaker_2", "speaker_0");

		const words = [
			{ text: "Um,", type: "word", speaker_id: null },
			{ text: " ", type: "spacing", speaker_id: null },
			{ text: "welcome", type: "word", speaker_id: "speaker_0" },
			{ text: " ", type: "spacing", speaker_id: "speaker_0" },
			{ text: "(laughter)", type: "audio_event", speaker_id: "speaker_1" },
			{ text: " ", type: "spacing", speaker_id: "speaker_0" },
			{ text: "back.", type: "word", speaker_id: "speaker_2" },
			{ text: " ", type: "spacing", speaker_id: "speaker_2" },
			{ text: "Thank", type: "word", speaker_id: "speaker_1" },
			{ text: " ", type: "spacing", speaker_id: "speaker_1" },
			{ text: "you.", type: "word", speaker_id: null },
		];

		const turns = splitDiarizedWordsIntoTurns(
			words,
			"Um, welcome (laughter) back. Thank you.",
			aliases,
		);

		expect(turns).toEqual([
			{
				speakerId: "speaker_0",
				text: "Um, welcome (laughter) back.",
				startChar: 0,
				endChar: 28,
			},
			{
				speakerId: "speaker_1",
				text: "Thank you.",
				startChar: 29,
				endChar: 39,
			},
		]);
	});

	it("falls back to unattributed fallbackText when words are empty or unattributed", () => {
		expect(splitDiarizedWordsIntoTurns([], "  Just text.  ")).toEqual([
			{
				text: "Just text.",
				startChar: 2,
				endChar: 12,
			},
		]);

		expect(
			splitDiarizedWordsIntoTurns(
				[{ text: "Hello", type: "word", speaker_id: null }],
				"Hello",
			),
		).toEqual([
			{
				text: "Hello",
				startChar: 0,
				endChar: 5,
			},
		]);
	});

	it("remaps detected entities to the matching split speaker turns", () => {
		const rawText = "I'm Dana Kim. Reach me at dana@example.com.";

		const turns = [
			{
				speakerId: "speaker_0",
				text: "I'm Dana Kim.",
				startChar: 0,
				endChar: 13,
			},
			{
				speakerId: "speaker_1",
				text: "Reach me at dana@example.com.",
				startChar: 14,
				endChar: 43,
			},
		];

		const partitioned = partitionEntitiesByTurns(
			[
				{
					text: "Dana Kim",
					entityType: "name",
					startChar: 4,
					endChar: 12,
				},
				{
					text: "dana@example.com",
					entityType: "email_address",
					startChar: 26,
					endChar: 42,
				},
			],
			turns,
		);

		expect(partitioned).toEqual([
			[
				{
					text: "Dana Kim",
					entityType: "name",
					startChar: 4,
					endChar: 12,
				},
			],
			[
				{
					text: "dana@example.com",
					entityType: "email_address",
					startChar: 12,
					endChar: 28,
				},
			],
		]);

		expect(
			turns[1]?.text.slice(
				partitioned[1]?.[0]?.startChar,
				partitioned[1]?.[0]?.endChar,
			),
		).toBe("dana@example.com");
		expect(rawText.slice(26, 42)).toBe("dana@example.com");
	});
});
