import { Option, Predicate, Schema } from "effect";
import type {
	SpeechCommitStrategy,
	SpeechEntityCategory,
	SpeechEntityRedactionMode,
} from "@/shared/speechConfig";

export const SCRIBE_V3_LIVE_MODEL_ID = "scribe_v3_live" as const;

export const DEFAULT_SCRIBE_BASE_URI = "wss://api.elevenlabs.io";

const TARGET_SAMPLE_RATE = 16_000;

const MAX_PREVIOUS_TEXT_CHARS = 50;

export type ScribeAudioFormat =
	| "pcm_8000"
	| "pcm_16000"
	| "pcm_22050"
	| "pcm_24000"
	| "pcm_44100"
	| "pcm_48000"
	| "ulaw_8000";

export type ScribeCommitStrategy = SpeechCommitStrategy | "manual";

export type ScribeMicrophoneOptions = {
	deviceId?: string;
	echoCancellation?: boolean;
	noiseSuppression?: boolean;
	autoGainControl?: boolean;
	channelCount?: number;
};

export type ScribeConnectOptions = {
	token: string;
	modelId?: string;
	baseUri?: string;
	audioFormat?: ScribeAudioFormat;
	commitStrategy?: ScribeCommitStrategy;
	vadSilenceThresholdSecs?: number;
	vadThreshold?: number;
	minSpeechDurationMs?: number;
	minSilenceDurationMs?: number;
	languageCode?: string;
	secondaryLanguages?: readonly string[];
	multilangMode?: boolean;
	includeTimestamps?: boolean;
	includeLanguageDetection?: boolean;
	keyterms?: readonly string[];
	keytermLibrary?: readonly string[];
	previousText?: string;
	noVerbatim?: boolean;
	diarize?: boolean;
	inferSpeakerNames?: boolean;
	filterBackgroundAudio?: boolean;
	entityDetection?: Exclude<SpeechEntityCategory, "off">;
	entityRedaction?: Exclude<SpeechEntityCategory, "off">;
	entityRedactionMode?: SpeechEntityRedactionMode;
	transcriptEdit?: string;
	keepaliveIntervalMs?: number;
	microphone?: ScribeMicrophoneOptions;
	sampleRate?: number;
};

const WordCharacterSchema = Schema.Struct({
	text: Schema.String,
	start: Schema.optionalKey(Schema.NullOr(Schema.Number)),
	end: Schema.optionalKey(Schema.NullOr(Schema.Number)),
});

const ScribeWordSchema = Schema.Struct({
	text: Schema.String,
	start: Schema.optionalKey(Schema.NullOr(Schema.Number)),
	end: Schema.optionalKey(Schema.NullOr(Schema.Number)),
	type: Schema.optionalKey(Schema.String),
	speaker_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
	logprob: Schema.optionalKey(Schema.Number),
	characters: Schema.optionalKey(
		Schema.NullOr(
			Schema.Array(Schema.Union([Schema.String, WordCharacterSchema])),
		),
	),
	channel_index: Schema.optionalKey(Schema.NullOr(Schema.Number)),
});

export type ScribeWord = Schema.Schema.Type<typeof ScribeWordSchema>;

const DetectedEntitySchema = Schema.Struct({
	text: Schema.String,
	entity_type: Schema.String,
	start_char: Schema.Number,
	end_char: Schema.Number,
});

export type ScribeDetectedEntity = Schema.Schema.Type<
	typeof DetectedEntitySchema
>;

const SessionStartedMessageSchema = Schema.Struct({
	message_type: Schema.Literal("session_started"),
	session_id: Schema.String,
});

const PartialTranscriptMessageSchema = Schema.Struct({
	message_type: Schema.Literal("partial_transcript"),
	text: Schema.String,
	turn_probability: Schema.optionalKey(Schema.NullOr(Schema.Number)),
	language_code: Schema.optionalKey(Schema.NullOr(Schema.String)),
	words: Schema.optionalKey(Schema.NullOr(Schema.Array(ScribeWordSchema))),
});

const CommittedTranscriptMessageSchema = Schema.Struct({
	message_type: Schema.Literal("committed_transcript"),
	text: Schema.String,
	segment_index: Schema.optionalKey(Schema.Number),
});

const CommittedTranscriptWithTimestampsMessageSchema = Schema.Struct({
	message_type: Schema.Literal("committed_transcript_with_timestamps"),
	text: Schema.String,
	language_code: Schema.optionalKey(Schema.NullOr(Schema.String)),
	words: Schema.optionalKey(Schema.NullOr(Schema.Array(ScribeWordSchema))),
	segment_index: Schema.optionalKey(Schema.Number),
});

const DiarizedTranscriptMessageSchema = Schema.Struct({
	message_type: Schema.Literal("diarized_transcript"),
	segment_index: Schema.Number,
	text: Schema.String,
	words: Schema.Array(ScribeWordSchema),
});

const SpeakersMergedMessageSchema = Schema.Struct({
	message_type: Schema.Literal("speakers_merged"),
	from_speaker_id: Schema.String,
	to_speaker_id: Schema.String,
});

const SpeakerNamesMessageSchema = Schema.Struct({
	message_type: Schema.Literal("speaker_names"),
	speaker_names: Schema.Record(Schema.String, Schema.String),
});

const CommittedTranscriptEntitiesMessageSchema = Schema.Struct({
	message_type: Schema.Literal("committed_transcript_entities"),
	text: Schema.String,
	entities: Schema.Array(DetectedEntitySchema),
});

const RedactedTranscriptMessageSchema = Schema.Struct({
	message_type: Schema.Literal("redacted_transcript"),
	text: Schema.String,
	redacted_text: Schema.String,
});

const EditedTranscriptMessageSchema = Schema.Struct({
	message_type: Schema.Literal("edited_transcript"),
	text: Schema.String,
	edited_text: Schema.String,
});

const KeytermsUpdatedMessageSchema = Schema.Struct({
	message_type: Schema.Literal("keyterms_updated"),
	keyterm_count: Schema.Number,
});

const KeytermsUpdateRejectedMessageSchema = Schema.Struct({
	message_type: Schema.Literal("keyterms_update_rejected"),
	reason: Schema.String,
	detail: Schema.String,
});

const ScribeWarningMessageSchema = Schema.Struct({
	message_type: Schema.Literal("warning"),
	warning: Schema.String,
});

const ScribeErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("error"),
	error: Schema.String,
});

const ScribeAuthErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("auth_error"),
	error: Schema.String,
});

const ScribeQuotaExceededErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("quota_exceeded"),
	error: Schema.String,
});

const ScribeCommitThrottledErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("commit_throttled"),
	error: Schema.String,
});

const ScribeTranscriberErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("transcriber_error"),
	error: Schema.String,
});

const ScribeUnacceptedTermsErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("unaccepted_terms"),
	error: Schema.String,
});

const ScribeRateLimitedErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("rate_limited"),
	error: Schema.String,
});

const ScribeInputErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("input_error"),
	error: Schema.String,
});

const ScribeInvalidRequestErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("invalid_request"),
	error: Schema.String,
});

const ScribeQueueOverflowErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("queue_overflow"),
	error: Schema.String,
});

const ScribeResourceExhaustedErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("resource_exhausted"),
	error: Schema.String,
});

const ScribeSessionTimeLimitExceededErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("session_time_limit_exceeded"),
	error: Schema.String,
});

const ScribeChunkSizeExceededErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("chunk_size_exceeded"),
	error: Schema.String,
});

const ScribeInsufficientAudioActivityErrorMessageSchema = Schema.Struct({
	message_type: Schema.Literal("insufficient_audio_activity"),
	error: Schema.String,
});

const ServerMessageSchema = Schema.Union([
	SessionStartedMessageSchema,
	PartialTranscriptMessageSchema,
	CommittedTranscriptMessageSchema,
	CommittedTranscriptWithTimestampsMessageSchema,
	DiarizedTranscriptMessageSchema,
	SpeakersMergedMessageSchema,
	SpeakerNamesMessageSchema,
	CommittedTranscriptEntitiesMessageSchema,
	RedactedTranscriptMessageSchema,
	EditedTranscriptMessageSchema,
	KeytermsUpdatedMessageSchema,
	KeytermsUpdateRejectedMessageSchema,
	ScribeWarningMessageSchema,
	ScribeErrorMessageSchema,
	ScribeAuthErrorMessageSchema,
	ScribeQuotaExceededErrorMessageSchema,
	ScribeCommitThrottledErrorMessageSchema,
	ScribeTranscriberErrorMessageSchema,
	ScribeUnacceptedTermsErrorMessageSchema,
	ScribeRateLimitedErrorMessageSchema,
	ScribeInputErrorMessageSchema,
	ScribeInvalidRequestErrorMessageSchema,
	ScribeQueueOverflowErrorMessageSchema,
	ScribeResourceExhaustedErrorMessageSchema,
	ScribeSessionTimeLimitExceededErrorMessageSchema,
	ScribeChunkSizeExceededErrorMessageSchema,
	ScribeInsufficientAudioActivityErrorMessageSchema,
]);

export type ScribeServerMessage = Schema.Schema.Type<
	typeof ServerMessageSchema
>;

export type ScribeSessionStartedEvent = Schema.Schema.Type<
	typeof SessionStartedMessageSchema
>;

export type ScribePartialTranscriptEvent = Schema.Schema.Type<
	typeof PartialTranscriptMessageSchema
>;

export type ScribeCommittedTranscriptEvent = Schema.Schema.Type<
	typeof CommittedTranscriptMessageSchema
>;

export type ScribeCommittedTranscriptWithTimestampsEvent = Schema.Schema.Type<
	typeof CommittedTranscriptWithTimestampsMessageSchema
>;

export type ScribeDiarizedTranscriptEvent = Schema.Schema.Type<
	typeof DiarizedTranscriptMessageSchema
>;

export type ScribeSpeakersMergedEvent = Schema.Schema.Type<
	typeof SpeakersMergedMessageSchema
>;

export type ScribeSpeakerNamesEvent = Schema.Schema.Type<
	typeof SpeakerNamesMessageSchema
>;

export type ScribeCommittedEntitiesEvent = Schema.Schema.Type<
	typeof CommittedTranscriptEntitiesMessageSchema
>;

export type ScribeRedactedTranscriptEvent = Schema.Schema.Type<
	typeof RedactedTranscriptMessageSchema
>;

export type ScribeEditedTranscriptEvent = Schema.Schema.Type<
	typeof EditedTranscriptMessageSchema
>;

export type ScribeKeytermsUpdatedEvent = Schema.Schema.Type<
	typeof KeytermsUpdatedMessageSchema
>;

export type ScribeKeytermsUpdateRejectedEvent = Schema.Schema.Type<
	typeof KeytermsUpdateRejectedMessageSchema
>;

export type ScribeWarningEvent = Schema.Schema.Type<
	typeof ScribeWarningMessageSchema
>;

export type ScribeErrorPayload = { error: string };

export type ScribeRealtimeListeners = {
	onOpen?: () => void;
	onClosing?: () => void;
	onClose?: (event: CloseEvent) => void;
	onSessionStarted?: (data: ScribeSessionStartedEvent) => void;
	onPartialTranscript?: (data: ScribePartialTranscriptEvent) => void;
	onCommittedTranscript?: (data: ScribeCommittedTranscriptEvent) => void;
	onCommittedTranscriptWithTimestamps?: (
		data: ScribeCommittedTranscriptWithTimestampsEvent,
	) => void;
	onDiarizedTranscript?: (data: ScribeDiarizedTranscriptEvent) => void;
	onSpeakersMerged?: (data: ScribeSpeakersMergedEvent) => void;
	onSpeakerNames?: (data: ScribeSpeakerNamesEvent) => void;
	onCommittedTranscriptEntities?: (data: ScribeCommittedEntitiesEvent) => void;
	onRedactedTranscript?: (data: ScribeRedactedTranscriptEvent) => void;
	onEditedTranscript?: (data: ScribeEditedTranscriptEvent) => void;
	onKeytermsUpdated?: (data: ScribeKeytermsUpdatedEvent) => void;
	onKeytermsUpdateRejected?: (data: ScribeKeytermsUpdateRejectedEvent) => void;
	onWarning?: (data: ScribeWarningEvent) => void;
	onError?: (error: Error) => void;
	onAuthError?: (data: ScribeErrorPayload) => void;
	onQuotaExceededError?: (data: ScribeErrorPayload) => void;
	onCommitThrottledError?: (data: ScribeErrorPayload) => void;
	onTranscriberError?: (data: ScribeErrorPayload) => void;
	onUnacceptedTermsError?: (data: ScribeErrorPayload) => void;
	onRateLimitedError?: (data: ScribeErrorPayload) => void;
	onInputError?: (data: ScribeErrorPayload) => void;
	onInvalidRequestError?: (data: ScribeErrorPayload) => void;
	onQueueOverflowError?: (data: ScribeErrorPayload) => void;
	onResourceExhaustedError?: (data: ScribeErrorPayload) => void;
	onSessionTimeLimitExceededError?: (data: ScribeErrorPayload) => void;
	onChunkSizeExceededError?: (data: ScribeErrorPayload) => void;
	onInsufficientAudioActivityError?: (data: ScribeErrorPayload) => void;
};

/**
 * Builds the `wss://.../v1/speech-to-text/realtime` URL for Scribe v3 Live,
 * automatically respecting ElevenLabs mutual-exclusion constraints so invalid
 * parameter combinations are never sent over the wire.
 */
export function buildScribeWebSocketUri(options: ScribeConnectOptions): string {
	const baseUri = (options.baseUri ?? DEFAULT_SCRIBE_BASE_URI).replace(
		/\/+$/,
		"",
	);

	const endpoint = `${baseUri}/v1/speech-to-text/realtime`;
	const params = new URLSearchParams();
	const modelId = options.modelId ?? SCRIBE_V3_LIVE_MODEL_ID;
	const isV3Live = modelId === SCRIBE_V3_LIVE_MODEL_ID;

	params.append("model_id", modelId);
	params.append("token", options.token);

	if (options.audioFormat !== undefined) {
		params.append("audio_format", options.audioFormat);
	}

	if (options.commitStrategy !== undefined) {
		const strategy =
			options.commitStrategy === "turn_prediction" && !isV3Live
				? "vad"
				: options.commitStrategy;

		params.append("commit_strategy", strategy);
	}

	const filterBackgroundAudio = Boolean(options.filterBackgroundAudio);

	if (options.vadSilenceThresholdSecs !== undefined) {
		const clamped = Math.min(
			3.0,
			Math.max(0.192, options.vadSilenceThresholdSecs),
		);

		params.append("vad_silence_threshold_secs", clamped.toString());
	}

	if (options.vadThreshold !== undefined && !filterBackgroundAudio) {
		const clamped = Math.min(0.9, Math.max(0.1, options.vadThreshold));
		params.append("vad_threshold", clamped.toString());
	}

	if (options.minSpeechDurationMs !== undefined) {
		const clamped = Math.round(
			Math.min(2_000, Math.max(50, options.minSpeechDurationMs)),
		);

		params.append("min_speech_duration_ms", clamped.toString());
	}

	if (options.minSilenceDurationMs !== undefined) {
		const clamped = Math.round(
			Math.min(2_000, Math.max(50, options.minSilenceDurationMs)),
		);

		params.append("min_silence_duration_ms", clamped.toString());
	}

	if (options.languageCode) {
		params.append("language_code", options.languageCode);
	}

	if (options.secondaryLanguages) {
		for (const code of options.secondaryLanguages) {
			if (code && code !== options.languageCode) {
				params.append("secondary_languages", code);
			}
		}
	}

	if (options.multilangMode && isV3Live) {
		params.append("multilang_mode", "true");
	}

	// ElevenLabs rejects filter_background_audio combined with include_timestamps or diarize.
	if (options.includeTimestamps && !filterBackgroundAudio) {
		params.append("include_timestamps", "true");
	}

	if (options.includeLanguageDetection) {
		params.append("include_language_detection", "true");
	}

	if (options.keyterms) {
		for (const term of options.keyterms) {
			if (term) params.append("keyterms", term);
		}
	}

	if (options.noVerbatim) {
		params.append("no_verbatim", "true");
	}

	const trimmedTranscriptEdit = options.transcriptEdit?.trim() ?? "";
	const hasTranscriptEdit = trimmedTranscriptEdit.length > 0;

	const entityRedaction = hasTranscriptEdit
		? undefined
		: options.entityRedaction;

	const entityDetection = hasTranscriptEdit
		? undefined
		: options.entityDetection;

	const diarize =
		Boolean(options.diarize) && isV3Live && !filterBackgroundAudio;

	if (diarize) {
		params.append("diarize", "true");

		if (options.inferSpeakerNames && !entityRedaction) {
			params.append("infer_speaker_names", "true");
		}
	}

	if (filterBackgroundAudio) {
		params.append("filter_background_audio", "true");
	}

	if (hasTranscriptEdit) {
		params.append("transcript_edit", trimmedTranscriptEdit);
	} else {
		if (entityDetection) {
			params.append("entity_detection", entityDetection);
		}

		if (entityRedaction) {
			params.append("entity_redaction", entityRedaction);

			if (options.entityRedactionMode) {
				params.append("entity_redaction_mode", options.entityRedactionMode);
			}
		}
	}

	if (options.keepaliveIntervalMs !== undefined) {
		const clamped = Math.round(
			Math.min(10_000, Math.max(500, options.keepaliveIntervalMs)),
		);

		params.append("keepalive_interval_ms", clamped.toString());
	}

	return `${endpoint}?${params.toString()}`;
}

const SCRIBE_WORKLET_SOURCE = `
class ScribeAudioProcessor extends AudioWorkletProcessor {
	constructor() {
		super();
		this.buffer = [];
		this.bufferSize = 4096;
		this.inputSampleRate = null;
		this.outputSampleRate = null;
		this.resampleRatio = 1;
		this.lastSample = 0;
		this.resampleAccumulator = 0;

		this.port.onmessage = ({ data }) => {
			if (data && data.type === "configure") {
				this.inputSampleRate = data.inputSampleRate;
				this.outputSampleRate = data.outputSampleRate;
				if (this.inputSampleRate && this.outputSampleRate) {
					this.resampleRatio = this.inputSampleRate / this.outputSampleRate;
				}
			}
		};
	}

	resample(inputData) {
		if (this.resampleRatio === 1 || !this.inputSampleRate) {
			return inputData;
		}
		const outputSamples = [];
		for (let i = 0; i < inputData.length; i++) {
			const currentSample = inputData[i];
			while (this.resampleAccumulator < 1) {
				const interpolated =
					this.lastSample +
					(currentSample - this.lastSample) * this.resampleAccumulator;
				outputSamples.push(interpolated);
				this.resampleAccumulator += this.resampleRatio;
			}
			this.resampleAccumulator -= 1;
			this.lastSample = currentSample;
		}
		return new Float32Array(outputSamples);
	}

	process(inputs) {
		const input = inputs[0];
		if (input && input.length > 0) {
			let channelData = input[0];
			if (this.resampleRatio !== 1) {
				channelData = this.resample(channelData);
			}
			for (let i = 0; i < channelData.length; i++) {
				this.buffer.push(channelData[i]);
			}
			if (this.buffer.length >= this.bufferSize) {
				const float32Array = new Float32Array(this.buffer);
				const int16Array = new Int16Array(float32Array.length);
				for (let i = 0; i < float32Array.length; i++) {
					const sample = Math.max(-1, Math.min(1, float32Array[i]));
					int16Array[i] = sample < 0 ? sample * 32768 : sample * 32767;
				}
				this.port.postMessage(
					{ audioData: int16Array.buffer },
					[int16Array.buffer],
				);
				this.buffer = [];
			}
		}
		return true;
	}
}
registerProcessor("scribeAudioProcessor", ScribeAudioProcessor);
`;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer);
	const chunks: string[] = [];
	const chunkSize = 0x8000;

	for (let offset = 0; offset < bytes.length; offset += chunkSize) {
		const slice = bytes.subarray(offset, offset + chunkSize);
		chunks.push(String.fromCharCode(...slice));
	}

	return btoa(chunks.join(""));
}

const WorkletAudioMessageSchema = Schema.Struct({
	audioData: Schema.instanceOf(ArrayBuffer),
});

function trimPreviousText(value: string | undefined): string | undefined {
	if (!value) return undefined;
	const trimmed = value.trim();

	if (!trimmed) return undefined;
	const chars = Array.from(trimmed);

	if (chars.length <= MAX_PREVIOUS_TEXT_CHARS) return trimmed;

	return chars.slice(chars.length - MAX_PREVIOUS_TEXT_CHARS).join("");
}

type InputAudioChunkPayload = {
	message_type: "input_audio_chunk";
	audio_base_64: string;
	commit: boolean;
	sample_rate: number;
	previous_text?: string;
	keyterm_library?: readonly string[];
};

export class ScribeRealtimeConnection {
	private readonly websocket: WebSocket;
	private readonly sampleRate: number;
	private readonly listeners = new Set<ScribeRealtimeListeners>();
	private readonly initialPreviousText: string | undefined;
	private readonly initialKeytermLibrary: readonly string[] | undefined;
	private firstChunkSent = false;
	private closed = false;
	private audioCleanup: (() => void) | null = null;

	constructor(options: ScribeConnectOptions) {
		this.sampleRate = options.microphone
			? TARGET_SAMPLE_RATE
			: (options.sampleRate ?? TARGET_SAMPLE_RATE);
		this.initialPreviousText = trimPreviousText(options.previousText);
		this.initialKeytermLibrary =
			options.keytermLibrary && options.keytermLibrary.length > 0
				? [...options.keytermLibrary]
				: undefined;

		const uri = buildScribeWebSocketUri(options);
		this.websocket = new WebSocket(uri);

		this.bindSocket(options.microphone);
	}

	subscribe(listener: ScribeRealtimeListeners): () => void {
		this.listeners.add(listener);

		if (this.websocket.readyState === WebSocket.OPEN) {
			listener.onOpen?.();
		}

		return () => {
			this.listeners.delete(listener);
		};
	}

	sendAudio(audioBase64: string, commit = false): void {
		if (this.closed || this.websocket.readyState !== WebSocket.OPEN) return;

		const payload: InputAudioChunkPayload = {
			message_type: "input_audio_chunk",
			audio_base_64: audioBase64,
			commit,
			sample_rate: this.sampleRate,
		};

		if (!this.firstChunkSent) {
			this.firstChunkSent = true;

			if (this.initialPreviousText) {
				payload.previous_text = this.initialPreviousText;
			}

			if (this.initialKeytermLibrary) {
				payload.keyterm_library = this.initialKeytermLibrary;
			}
		}

		this.websocket.send(JSON.stringify(payload));
	}

	updateKeyterms(keyterms: readonly string[]): boolean {
		if (this.closed || this.websocket.readyState !== WebSocket.OPEN) {
			return false;
		}

		this.websocket.send(
			JSON.stringify({
				message_type: "update_keyterms",
				keyterms: [...keyterms],
			}),
		);

		return true;
	}

	close(): void {
		if (this.closed) return;
		this.closed = true;

		for (const listener of this.listeners) {
			listener.onClosing?.();
		}

		if (this.audioCleanup) {
			this.audioCleanup();
			this.audioCleanup = null;
		}

		if (
			this.websocket.readyState === WebSocket.CONNECTING ||
			this.websocket.readyState === WebSocket.OPEN
		) {
			this.websocket.close(1000, "User ended session");
		}
	}

	private bindSocket(microphone: ScribeMicrophoneOptions | undefined): void {
		this.websocket.addEventListener("open", () => {
			if (this.closed) return;

			for (const listener of this.listeners) {
				listener.onOpen?.();
			}

			if (microphone) {
				void this.startMicrophone(microphone);
			}
		});

		this.websocket.addEventListener("message", (event) => {
			if (!Predicate.isString(event.data)) return;
			this.handleMessage(event.data);
		});

		this.websocket.addEventListener("error", () => {
			this.emitError(new Error("WebSocket error"));
		});

		this.websocket.addEventListener("close", (event) => {
			this.closed = true;

			if (this.audioCleanup) {
				this.audioCleanup();
				this.audioCleanup = null;
			}

			if (!event.wasClean || (event.code !== 1000 && event.code !== 1005)) {
				this.emitError(
					new Error(
						`WebSocket closed unexpectedly: ${event.code} - ${event.reason || "No reason provided"}`,
					),
				);
			}

			for (const listener of this.listeners) {
				listener.onClose?.(event);
			}
		});
	}

	private async startMicrophone(
		config: ScribeMicrophoneOptions,
	): Promise<void> {
		let stream: MediaStream | null = null;
		let audioContext: AudioContext | null = null;
		let source: MediaStreamAudioSourceNode | null = null;
		let workletNode: AudioWorkletNode | null = null;

		const cleanup = () => {
			if (stream) {
				for (const track of stream.getTracks()) {
					track.stop();
				}
			}

			source?.disconnect();
			workletNode?.disconnect();

			if (audioContext) {
				void audioContext.close();
			}
		};

		try {
			stream = await navigator.mediaDevices.getUserMedia({
				audio: {
					deviceId: config.deviceId,
					echoCancellation: config.echoCancellation ?? true,
					noiseSuppression: config.noiseSuppression ?? true,
					autoGainControl: config.autoGainControl ?? true,
					channelCount: config.channelCount ?? 1,
					sampleRate: { ideal: TARGET_SAMPLE_RATE },
				},
			});

			if (this.closed) {
				cleanup();

				return;
			}

			const [audioTrack] = stream.getAudioTracks();
			const streamSampleRate = audioTrack?.getSettings().sampleRate;

			audioContext = new AudioContext(
				streamSampleRate ? { sampleRate: streamSampleRate } : {},
			);

			const blobUrl = URL.createObjectURL(
				new Blob([SCRIBE_WORKLET_SOURCE], { type: "application/javascript" }),
			);

			try {
				await audioContext.audioWorklet.addModule(blobUrl);
			} finally {
				URL.revokeObjectURL(blobUrl);
			}

			if (this.closed) {
				cleanup();

				return;
			}

			source = audioContext.createMediaStreamSource(stream);
			workletNode = new AudioWorkletNode(audioContext, "scribeAudioProcessor");

			if (audioContext.sampleRate !== TARGET_SAMPLE_RATE) {
				workletNode.port.postMessage({
					type: "configure",
					inputSampleRate: audioContext.sampleRate,
					outputSampleRate: TARGET_SAMPLE_RATE,
				});
			}

			workletNode.port.onmessage = (event: MessageEvent) => {
				if (this.closed) return;

				const parsed = Schema.decodeUnknownOption(WorkletAudioMessageSchema)(
					event.data,
				);

				if (Option.isNone(parsed)) return;
				this.sendAudio(arrayBufferToBase64(parsed.value.audioData));
			};

			source.connect(workletNode);

			if (audioContext.state === "suspended") {
				await audioContext.resume();
			}

			if (this.closed) {
				cleanup();

				return;
			}

			this.audioCleanup = cleanup;
		} catch (cause) {
			cleanup();

			if (!this.closed) {
				this.emitError(
					cause instanceof Error
						? cause
						: new Error("Failed to start microphone capture"),
				);
			}
		}
	}

	private emitError(error: Error): void {
		for (const listener of this.listeners) {
			listener.onError?.(error);
		}
	}

	private handleMessage(raw: string): void {
		let decoded: Option.Option<Schema.Schema.Type<typeof ServerMessageSchema>>;

		try {
			decoded = Schema.decodeUnknownOption(ServerMessageSchema)(
				JSON.parse(raw),
			);
		} catch (cause) {
			this.emitError(
				new Error(`Failed to parse Scribe message: ${String(cause)}`),
			);

			return;
		}

		if (Option.isNone(decoded)) return;
		const message = decoded.value;

		switch (message.message_type) {
			case "session_started":
				for (const listener of this.listeners) {
					listener.onSessionStarted?.(message);
				}

				break;
			case "partial_transcript":
				for (const listener of this.listeners) {
					listener.onPartialTranscript?.(message);
				}

				break;
			case "committed_transcript":
				for (const listener of this.listeners) {
					listener.onCommittedTranscript?.(message);
				}

				break;
			case "committed_transcript_with_timestamps":
				for (const listener of this.listeners) {
					listener.onCommittedTranscriptWithTimestamps?.(message);
				}

				break;
			case "diarized_transcript":
				for (const listener of this.listeners) {
					listener.onDiarizedTranscript?.(message);
				}

				break;
			case "speakers_merged":
				for (const listener of this.listeners) {
					listener.onSpeakersMerged?.(message);
				}

				break;
			case "speaker_names":
				for (const listener of this.listeners) {
					listener.onSpeakerNames?.(message);
				}

				break;
			case "committed_transcript_entities":
				for (const listener of this.listeners) {
					listener.onCommittedTranscriptEntities?.(message);
				}

				break;
			case "redacted_transcript":
				for (const listener of this.listeners) {
					listener.onRedactedTranscript?.(message);
				}

				break;
			case "edited_transcript":
				for (const listener of this.listeners) {
					listener.onEditedTranscript?.(message);
				}

				break;
			case "keyterms_updated":
				for (const listener of this.listeners) {
					listener.onKeytermsUpdated?.(message);
				}

				break;
			case "keyterms_update_rejected":
				for (const listener of this.listeners) {
					listener.onKeytermsUpdateRejected?.(message);
				}

				break;
			case "warning":
				for (const listener of this.listeners) {
					listener.onWarning?.(message);
				}

				break;
			case "auth_error":
				for (const listener of this.listeners) {
					listener.onAuthError?.(message);
				}

				break;
			case "quota_exceeded":
				for (const listener of this.listeners) {
					listener.onQuotaExceededError?.(message);
				}

				break;
			case "commit_throttled":
				for (const listener of this.listeners) {
					listener.onCommitThrottledError?.(message);
				}

				break;
			case "transcriber_error":
				for (const listener of this.listeners) {
					listener.onTranscriberError?.(message);
				}

				break;
			case "unaccepted_terms":
				for (const listener of this.listeners) {
					listener.onUnacceptedTermsError?.(message);
				}

				break;
			case "rate_limited":
				for (const listener of this.listeners) {
					listener.onRateLimitedError?.(message);
				}

				break;
			case "input_error":
				for (const listener of this.listeners) {
					listener.onInputError?.(message);
				}

				break;
			case "invalid_request":
				for (const listener of this.listeners) {
					listener.onInvalidRequestError?.(message);
				}

				break;
			case "queue_overflow":
				for (const listener of this.listeners) {
					listener.onQueueOverflowError?.(message);
				}

				break;
			case "resource_exhausted":
				for (const listener of this.listeners) {
					listener.onResourceExhaustedError?.(message);
				}

				break;
			case "session_time_limit_exceeded":
				for (const listener of this.listeners) {
					listener.onSessionTimeLimitExceededError?.(message);
				}

				break;
			case "chunk_size_exceeded":
				for (const listener of this.listeners) {
					listener.onChunkSizeExceededError?.(message);
				}

				break;
			case "insufficient_audio_activity":
				for (const listener of this.listeners) {
					listener.onInsufficientAudioActivityError?.(message);
				}

				break;
			case "error":
				this.emitError(new Error(message.error));

				break;
		}
	}
}
