import { Predicate } from "effect";
import { type Dispatch, type SetStateAction, useMemo, useState } from "react";
import { parseAndValidateKeytermLibrary } from "@/shared/keyterms";
import {
	MAX_TRANSCRIPT_EDIT_CHARS,
	type PartialSessionSpeechConfig,
	resolveSessionSpeechConfig,
	type SessionSpeechConfig,
} from "@/shared/speechConfig";

function configsEqual(
	left: SessionSpeechConfig,
	right: SessionSpeechConfig,
): boolean {
	return (
		left.commitStrategy === right.commitStrategy &&
		left.multilangMode === right.multilangMode &&
		left.diarize === right.diarize &&
		left.inferSpeakerNames === right.inferSpeakerNames &&
		left.filterBackgroundAudio === right.filterBackgroundAudio &&
		left.noVerbatim === right.noVerbatim &&
		left.entityDetection === right.entityDetection &&
		left.entityRedaction === right.entityRedaction &&
		left.entityRedactionMode === right.entityRedactionMode &&
		left.transcriptEdit === right.transcriptEdit
	);
}

export function useSpeechSettingsDraft({
	open,
	initialConfig,
	initialLibraryText,
	libraryLoaded,
}: {
	open: boolean;
	initialConfig: PartialSessionSpeechConfig | undefined;
	initialLibraryText: string;
	libraryLoaded: boolean;
}) {
	const savedConfig = useMemo(
		() => resolveSessionSpeechConfig(initialConfig),
		[initialConfig],
	);

	const [draftOverride, setDraftOverride] =
		useState<SessionSpeechConfig | null>(null);

	const [libraryOverride, setLibraryOverride] = useState<string | null>(null);
	const [wasOpen, setWasOpen] = useState(open);

	if (open !== wasOpen) {
		setWasOpen(open);

		if (!open) {
			setDraftOverride(null);
			setLibraryOverride(null);
		}
	}

	const draft = draftOverride ?? savedConfig;

	const libraryText =
		libraryOverride ?? (libraryLoaded ? initialLibraryText : "");

	const setDraft: Dispatch<SetStateAction<SessionSpeechConfig>> = (updater) => {
		setDraftOverride((current) => {
			const base = current ?? savedConfig;

			return Predicate.isFunction(updater) ? updater(base) : updater;
		});
	};

	const parsedLibrary = useMemo(
		() => parseAndValidateKeytermLibrary(libraryText),
		[libraryText],
	);

	const normalizedDraft = useMemo(
		() => resolveSessionSpeechConfig(draft),
		[draft],
	);

	const configDirty = !configsEqual(normalizedDraft, savedConfig);

	const libraryDirty =
		libraryLoaded &&
		libraryOverride !== null &&
		(parsedLibrary.ok
			? parsedLibrary.normalizedText !== initialLibraryText
			: true);

	const transcriptEditLength = Array.from(draft.transcriptEdit).length;

	return {
		draft,
		setDraft,
		libraryText,
		setLibraryText: setLibraryOverride,
		parsedLibrary,
		normalizedDraft,
		libraryDirty,
		isDirty: configDirty || libraryDirty,
		hasTranscriptEdit: normalizedDraft.transcriptEdit.length > 0,
		hasEntityRedaction: normalizedDraft.entityRedaction !== "off",
		transcriptEditLength,
		transcriptEditTooLong: transcriptEditLength > MAX_TRANSCRIPT_EDIT_CHARS,
	};
}
