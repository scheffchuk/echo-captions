import { describe, expect, it } from "vitest";
import {
	buildSessionKeytermLibrary,
	MAX_KEYTERM_LIBRARY_TERM_CHARS,
	MAX_REALTIME_KEYTERMS,
	MAX_REALTIME_KEYTERMS_TOTAL_CHARS,
	parseAndValidateKeytermLibrary,
	partitionGlossaryKeyterms,
} from "@/shared/keyterms";

describe("Scribe v3 Live keyterms & keyterm library", () => {
	it("deduplicates glossary terms and spills overflow into the keyterm library", () => {
		const mappings = [
			{ term: "ElevenLabs", targetLanguage: "ja", translation: "ElevenLabs" },
			{ term: "elevenlabs", targetLanguage: "ko", translation: "ElevenLabs" },
			...Array.from({ length: MAX_REALTIME_KEYTERMS + 5 }, (_, index) => ({
				term: `Term${index}`,
				targetLanguage: "ja",
				translation: `用語${index}`,
			})),
		];

		const { keyterms, overflowForLibrary } =
			partitionGlossaryKeyterms(mappings);

		expect(keyterms).toHaveLength(MAX_REALTIME_KEYTERMS);
		expect(keyterms[0]).toBe("ElevenLabs");
		expect(
			keyterms.reduce((sum, term) => sum + Array.from(term).length, 0),
		).toBeLessThanOrEqual(MAX_REALTIME_KEYTERMS_TOTAL_CHARS);
		expect(overflowForLibrary).toHaveLength(6);
	});

	it("validates and deduplicates keyterm library lines", () => {
		const parsed = parseAndValidateKeytermLibrary(
			"Acetaminophen\n  Metoprolol  \nacetaminophen\n\nAtorvastatin",
		);

		expect(parsed).toEqual({
			ok: true,
			terms: ["Acetaminophen", "Metoprolol", "Atorvastatin"],
			normalizedText: "Acetaminophen\nMetoprolol\nAtorvastatin",
		});

		const tooLong = parseAndValidateKeytermLibrary(
			"x".repeat(MAX_KEYTERM_LIBRARY_TERM_CHARS + 1),
		);

		expect(tooLong.ok).toBe(false);
	});

	it("merges library terms and overflow glossary terms without duplicates", () => {
		expect(
			buildSessionKeytermLibrary(["Scribe", "Convex"], ["scribe", "TanStack"]),
		).toEqual(["Scribe", "Convex", "TanStack"]);
	});
});
