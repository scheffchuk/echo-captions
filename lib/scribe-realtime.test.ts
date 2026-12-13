// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	buildScribeWebSocketUri,
	SCRIBE_V3_LIVE_MODEL_ID,
	ScribeRealtimeConnection,
	type ScribeServerMessage,
} from "@/lib/scribe-realtime";

class MockWebSocket extends EventTarget {
	static CONNECTING = 0;
	static OPEN = 1;
	static CLOSING = 2;
	static CLOSED = 3;
	static instances: MockWebSocket[] = [];
	readonly url: string;
	readonly sent: string[] = [];
	readyState = MockWebSocket.CONNECTING;

	constructor(url: string) {
		super();
		this.url = url;
		MockWebSocket.instances.push(this);
	}

	send(data: string) {
		this.sent.push(data);
	}

	close() {
		this.readyState = MockWebSocket.CLOSED;
		this.dispatchEvent(new CloseEvent("close", { code: 1000, wasClean: true }));
	}

	open() {
		this.readyState = MockWebSocket.OPEN;
		this.dispatchEvent(new Event("open"));
	}

	receive(payload: ScribeServerMessage) {
		this.dispatchEvent(
			new MessageEvent("message", { data: JSON.stringify(payload) }),
		);
	}
}

beforeEach(() => {
	MockWebSocket.instances = [];
	vi.stubGlobal("WebSocket", MockWebSocket);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("buildScribeWebSocketUri", () => {
	it("encodes all Scribe v3 Live query parameters", () => {
		const uri = buildScribeWebSocketUri({
			token: "tok_123",
			modelId: SCRIBE_V3_LIVE_MODEL_ID,
			audioFormat: "pcm_16000",
			commitStrategy: "turn_prediction",
			vadSilenceThresholdSecs: 1.5,
			vadThreshold: 0.3,
			languageCode: "en",
			secondaryLanguages: ["ja", "ko"],
			multilangMode: true,
			includeTimestamps: true,
			includeLanguageDetection: true,
			keyterms: ["ElevenLabs", "Scribe"],
			noVerbatim: true,
			diarize: true,
			inferSpeakerNames: true,
			keepaliveIntervalMs: 5_000,
		});

		const parsed = new URL(uri);
		expect(parsed.pathname).toBe("/v1/speech-to-text/realtime");
		expect(parsed.searchParams.get("model_id")).toBe("scribe_v3_live");
		expect(parsed.searchParams.get("commit_strategy")).toBe("turn_prediction");
		expect(parsed.searchParams.get("language_code")).toBe("en");
		expect(parsed.searchParams.getAll("secondary_languages")).toEqual([
			"ja",
			"ko",
		]);
		expect(parsed.searchParams.get("multilang_mode")).toBe("true");
		expect(parsed.searchParams.get("diarize")).toBe("true");
		expect(parsed.searchParams.get("infer_speaker_names")).toBe("true");
		expect(parsed.searchParams.getAll("keyterms")).toEqual([
			"ElevenLabs",
			"Scribe",
		]);
		expect(parsed.searchParams.get("no_verbatim")).toBe("true");
		expect(parsed.searchParams.get("keepalive_interval_ms")).toBe("5000");
	});

	it("enforces mutual exclusions for background audio filter, redaction, and transcript editing", () => {
		const filtered = new URL(
			buildScribeWebSocketUri({
				token: "tok",
				filterBackgroundAudio: true,
				includeTimestamps: true,
				diarize: true,
				inferSpeakerNames: true,
				vadThreshold: 0.3,
			}),
		);

		expect(filtered.searchParams.get("filter_background_audio")).toBe("true");
		expect(filtered.searchParams.get("include_timestamps")).toBeNull();
		expect(filtered.searchParams.get("diarize")).toBeNull();
		expect(filtered.searchParams.get("infer_speaker_names")).toBeNull();
		expect(filtered.searchParams.get("vad_threshold")).toBeNull();

		const redacted = new URL(
			buildScribeWebSocketUri({
				token: "tok",
				diarize: true,
				inferSpeakerNames: true,
				entityRedaction: "pii",
				entityRedactionMode: "redacted",
			}),
		);

		expect(redacted.searchParams.get("diarize")).toBe("true");
		expect(redacted.searchParams.get("infer_speaker_names")).toBeNull();
		expect(redacted.searchParams.get("entity_redaction")).toBe("pii");
		expect(redacted.searchParams.get("entity_redaction_mode")).toBe("redacted");

		const edited = new URL(
			buildScribeWebSocketUri({
				token: "tok",
				transcriptEdit: "Use ISO dates",
				entityDetection: "all",
				entityRedaction: "pii",
			}),
		);

		expect(edited.searchParams.get("transcript_edit")).toBe("Use ISO dates");
		expect(edited.searchParams.get("entity_detection")).toBeNull();
		expect(edited.searchParams.get("entity_redaction")).toBeNull();
	});
});

describe("ScribeRealtimeConnection", () => {
	it("attaches keyterm_library and previous_text only to the first audio chunk and supports update_keyterms", () => {
		const connection = new ScribeRealtimeConnection({
			token: "tok",
			previousText: "Previous talk context",
			keytermLibrary: ["Acetaminophen", "Metoprolol"],
		});

		const socket = MockWebSocket.instances[0];

		if (!socket) throw new Error("Expected WebSocket");
		socket.open();

		connection.sendAudio("AAAA");
		connection.sendAudio("BBBB");
		expect(connection.updateKeyterms(["ElevenLabs", "Scribe"])).toBe(true);

		expect(JSON.parse(socket.sent[0] ?? "{}")).toEqual({
			message_type: "input_audio_chunk",
			audio_base_64: "AAAA",
			commit: false,
			sample_rate: 16_000,
			previous_text: "Previous talk context",
			keyterm_library: ["Acetaminophen", "Metoprolol"],
		});
		expect(JSON.parse(socket.sent[1] ?? "{}")).toEqual({
			message_type: "input_audio_chunk",
			audio_base_64: "BBBB",
			commit: false,
			sample_rate: 16_000,
		});
		expect(JSON.parse(socket.sent[2] ?? "{}")).toEqual({
			message_type: "update_keyterms",
			keyterms: ["ElevenLabs", "Scribe"],
		});

		connection.close();
	});

	it("dispatches all Scribe v3 Live server events cleanly", () => {
		const onPartialTranscript = vi.fn();
		const onDiarizedTranscript = vi.fn();
		const onSpeakersMerged = vi.fn();
		const onSpeakerNames = vi.fn();
		const onCommittedTranscriptEntities = vi.fn();
		const onRedactedTranscript = vi.fn();
		const onEditedTranscript = vi.fn();
		const onKeytermsUpdated = vi.fn();
		const onKeytermsUpdateRejected = vi.fn();
		const onInvalidRequestError = vi.fn();

		const connection = new ScribeRealtimeConnection({ token: "tok" });
		connection.subscribe({
			onPartialTranscript,
			onDiarizedTranscript,
			onSpeakersMerged,
			onSpeakerNames,
			onCommittedTranscriptEntities,
			onRedactedTranscript,
			onEditedTranscript,
			onKeytermsUpdated,
			onKeytermsUpdateRejected,
			onInvalidRequestError,
		});

		const socket = MockWebSocket.instances[0];

		if (!socket) throw new Error("Expected WebSocket");
		socket.open();

		socket.receive({
			message_type: "partial_transcript",
			text: "Hello",
			turn_probability: 0.42,
			language_code: "eng",
			words: [{ text: "Hello", type: "word", speaker_id: "speaker_0" }],
		});
		socket.receive({
			message_type: "diarized_transcript",
			segment_index: 0,
			text: "Hello.",
			words: [{ text: "Hello.", type: "word", speaker_id: "speaker_0" }],
		});
		socket.receive({
			message_type: "speakers_merged",
			from_speaker_id: "speaker_1",
			to_speaker_id: "speaker_0",
		});
		socket.receive({
			message_type: "speaker_names",
			speaker_names: { speaker_0: "Dana Kim" },
		});
		socket.receive({
			message_type: "committed_transcript_entities",
			text: "My name is Dana Kim.",
			entities: [
				{
					text: "Dana Kim",
					entity_type: "person_name",
					start_char: 11,
					end_char: 19,
				},
			],
		});
		socket.receive({
			message_type: "redacted_transcript",
			text: "Call 555-0100",
			redacted_text: "Call [PHONE_NUMBER_1]",
		});
		socket.receive({
			message_type: "edited_transcript",
			text: "July twelfth",
			edited_text: "2026-07-12",
		});
		socket.receive({
			message_type: "keyterms_updated",
			keyterm_count: 2,
		});
		socket.receive({
			message_type: "keyterms_update_rejected",
			reason: "too_many_terms",
			detail: "Maximum 100 keyterms",
		});
		socket.receive({
			message_type: "invalid_request",
			error: "Conflicting parameters",
		});

		expect(onPartialTranscript).toHaveBeenCalledWith(
			expect.objectContaining({
				text: "Hello",
				turn_probability: 0.42,
				language_code: "eng",
			}),
		);
		expect(onDiarizedTranscript).toHaveBeenCalledWith(
			expect.objectContaining({ segment_index: 0, text: "Hello." }),
		);
		expect(onSpeakersMerged).toHaveBeenCalledWith(
			expect.objectContaining({
				from_speaker_id: "speaker_1",
				to_speaker_id: "speaker_0",
			}),
		);
		expect(onSpeakerNames).toHaveBeenCalledWith(
			expect.objectContaining({ speaker_names: { speaker_0: "Dana Kim" } }),
		);
		expect(onCommittedTranscriptEntities).toHaveBeenCalledOnce();
		expect(onRedactedTranscript).toHaveBeenCalledWith(
			expect.objectContaining({ redacted_text: "Call [PHONE_NUMBER_1]" }),
		);
		expect(onEditedTranscript).toHaveBeenCalledWith(
			expect.objectContaining({ edited_text: "2026-07-12" }),
		);
		expect(onKeytermsUpdated).toHaveBeenCalledWith(
			expect.objectContaining({ keyterm_count: 2 }),
		);
		expect(onKeytermsUpdateRejected).toHaveBeenCalledWith(
			expect.objectContaining({ reason: "too_many_terms" }),
		);
		expect(onInvalidRequestError).toHaveBeenCalledWith(
			expect.objectContaining({ error: "Conflicting parameters" }),
		);

		connection.close();
	});
});
