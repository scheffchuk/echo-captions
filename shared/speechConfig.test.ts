import { describe, expect, it } from "vitest";
import {
	DEFAULT_SPEECH_CONFIG,
	formatSpeechConfigSummary,
	MAX_TRANSCRIPT_EDIT_CHARS,
	resolveSessionSpeechConfig,
} from "@/shared/speechConfig";

describe("session speech configuration", () => {
	it("defaults to Scribe v3 Live turn prediction, multilingual mode, diarization, and speaker names", () => {
		expect(resolveSessionSpeechConfig()).toEqual(DEFAULT_SPEECH_CONFIG);
		expect(DEFAULT_SPEECH_CONFIG.commitStrategy).toBe("turn_prediction");
		expect(DEFAULT_SPEECH_CONFIG.multilangMode).toBe(true);
		expect(DEFAULT_SPEECH_CONFIG.diarize).toBe(true);
		expect(DEFAULT_SPEECH_CONFIG.inferSpeakerNames).toBe(true);
	});

	it("disables diarization and speaker names when background audio filtering is enabled", () => {
		const resolved = resolveSessionSpeechConfig({
			filterBackgroundAudio: true,
			diarize: true,
			inferSpeakerNames: true,
		});

		expect(resolved.filterBackgroundAudio).toBe(true);
		expect(resolved.diarize).toBe(false);
		expect(resolved.inferSpeakerNames).toBe(false);
	});

	it("disables speaker name inference when entity redaction is enabled", () => {
		const resolved = resolveSessionSpeechConfig({
			diarize: true,
			inferSpeakerNames: true,
			entityRedaction: "pii",
			entityRedactionMode: "redacted",
		});

		expect(resolved.diarize).toBe(true);
		expect(resolved.inferSpeakerNames).toBe(false);
		expect(resolved.entityRedaction).toBe("pii");
		expect(resolved.entityRedactionMode).toBe("redacted");
	});

	it("disables entity detection and redaction when transcript editing is set", () => {
		const resolved = resolveSessionSpeechConfig({
			transcriptEdit: "  Write all dates in ISO 8601 format.  ",
			entityDetection: "all",
			entityRedaction: "pii",
		});

		expect(resolved.transcriptEdit).toBe("Write all dates in ISO 8601 format.");
		expect(resolved.entityDetection).toBe("off");
		expect(resolved.entityRedaction).toBe("off");
	});

	it("caps transcript editing instructions at 2000 Unicode characters", () => {
		const resolved = resolveSessionSpeechConfig({
			transcriptEdit: "a".repeat(MAX_TRANSCRIPT_EDIT_CHARS + 50),
		});

		expect(Array.from(resolved.transcriptEdit)).toHaveLength(
			MAX_TRANSCRIPT_EDIT_CHARS,
		);
	});

	it("formats concise operator summaries", () => {
		expect(formatSpeechConfigSummary(DEFAULT_SPEECH_CONFIG)).toBe(
			"turn · speakers",
		);
		expect(
			formatSpeechConfigSummary(
				resolveSessionSpeechConfig({
					multilangMode: false,
				}),
			),
		).toBe("turn · single-lang · speakers");
		expect(
			formatSpeechConfigSummary(
				resolveSessionSpeechConfig({
					commitStrategy: "vad",
					multilangMode: false,
					filterBackgroundAudio: true,
					entityRedaction: "pii",
				}),
			),
		).toBe("vad · single-lang · filter · redact");
	});
});
