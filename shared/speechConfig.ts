export type SpeechCommitStrategy = "turn_prediction" | "vad";

export type SpeechEntityCategory = "off" | "pii" | "phi" | "pci" | "all";

export type SpeechEntityRedactionMode =
	| "enumerated_entity_type"
	| "entity_type"
	| "redacted";

export type SessionSpeechConfig = {
	commitStrategy: SpeechCommitStrategy;
	multilangMode: boolean;
	diarize: boolean;
	inferSpeakerNames: boolean;
	filterBackgroundAudio: boolean;
	noVerbatim: boolean;
	entityDetection: SpeechEntityCategory;
	entityRedaction: SpeechEntityCategory;
	entityRedactionMode: SpeechEntityRedactionMode;
	transcriptEdit: string;
};

export type PartialSessionSpeechConfig = Partial<SessionSpeechConfig>;

export const MAX_TRANSCRIPT_EDIT_CHARS = 2_000;

export const DEFAULT_SPEECH_CONFIG: SessionSpeechConfig = {
	commitStrategy: "turn_prediction",
	multilangMode: true,
	diarize: true,
	inferSpeakerNames: true,
	filterBackgroundAudio: false,
	noVerbatim: false,
	entityDetection: "off",
	entityRedaction: "off",
	entityRedactionMode: "enumerated_entity_type",
	transcriptEdit: "",
};

/**
 * Resolves a stored or partial session speech configuration into a valid
 * Scribe v3 Live configuration, enforcing ElevenLabs API mutual exclusions:
 * - `filter_background_audio` cannot be combined with `diarize` or `include_timestamps`.
 * - `infer_speaker_names` requires `diarize` and cannot be combined with `entity_redaction`.
 * - `transcript_edit` cannot be combined with `entity_detection` or `entity_redaction`.
 */
export function resolveSessionSpeechConfig(
	input?: PartialSessionSpeechConfig | null,
): SessionSpeechConfig {
	const commitStrategy: SpeechCommitStrategy =
		input?.commitStrategy === "vad" ? "vad" : "turn_prediction";

	const multilangMode =
		input?.multilangMode ?? DEFAULT_SPEECH_CONFIG.multilangMode;

	const filterBackgroundAudio = Boolean(input?.filterBackgroundAudio);

	const diarize = filterBackgroundAudio
		? false
		: (input?.diarize ?? DEFAULT_SPEECH_CONFIG.diarize);

	const noVerbatim = Boolean(input?.noVerbatim);

	const rawTranscriptEdit = (input?.transcriptEdit ?? "").trim();

	const transcriptEdit = Array.from(rawTranscriptEdit)
		.slice(0, MAX_TRANSCRIPT_EDIT_CHARS)
		.join("");

	const hasTranscriptEdit = transcriptEdit.length > 0;

	const entityRedaction: SpeechEntityCategory = hasTranscriptEdit
		? "off"
		: normalizeEntityCategory(input?.entityRedaction);

	const entityDetection: SpeechEntityCategory = hasTranscriptEdit
		? "off"
		: normalizeEntityCategory(input?.entityDetection);

	const entityRedactionMode: SpeechEntityRedactionMode =
		input?.entityRedactionMode === "entity_type" ||
		input?.entityRedactionMode === "redacted"
			? input.entityRedactionMode
			: "enumerated_entity_type";

	const inferSpeakerNames =
		diarize && entityRedaction === "off"
			? (input?.inferSpeakerNames ?? DEFAULT_SPEECH_CONFIG.inferSpeakerNames)
			: false;

	return {
		commitStrategy,
		multilangMode,
		diarize,
		inferSpeakerNames,
		filterBackgroundAudio,
		noVerbatim,
		entityDetection,
		entityRedaction,
		entityRedactionMode,
		transcriptEdit,
	};
}

function normalizeEntityCategory(
	value: SpeechEntityCategory | undefined,
): SpeechEntityCategory {
	switch (value) {
		case "pii":
		case "phi":
		case "pci":
		case "all":
			return value;
		default:
			return "off";
	}
}

export function formatSpeechConfigSummary(config: SessionSpeechConfig): string {
	const parts: string[] = [
		config.commitStrategy === "turn_prediction" ? "turn" : "vad",
	];

	if (!config.multilangMode) {
		parts.push("single-lang");
	}

	if (config.diarize) {
		parts.push("speakers");
	}

	if (config.filterBackgroundAudio) {
		parts.push("filter");
	}

	if (config.entityRedaction !== "off") {
		parts.push("redact");
	} else if (config.transcriptEdit.length > 0) {
		parts.push("edit");
	}

	return parts.join(" · ");
}
