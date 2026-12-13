export type CaptionEntity = {
	text: string;
	entityType: string;
	startChar: number;
	endChar: number;
};

export type CaptionSegment = {
	broadcastId?: string;
	sourceText: string;
	sourceLanguage: string;
	speakerId?: string;
	entities?: readonly CaptionEntity[];
	translations: Record<string, string>;
	status: "translating" | "translated" | "failed";
};

export function getSegmentDisplay(segment: CaptionSegment, code: string) {
	if (code === segment.sourceLanguage) {
		return { text: segment.sourceText, pending: false };
	}

	const translated = segment.translations[code];

	if (translated) {
		return { text: translated, pending: false };
	}

	// Missing target (partial failure) or in-flight/failed — show source as pending.
	return { text: segment.sourceText, pending: true };
}
