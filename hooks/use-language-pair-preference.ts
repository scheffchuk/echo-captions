import { useState, useSyncExternalStore } from "react";
import type { LanguagePair } from "@/lib/languages";
import {
	isLanguagePairAvailable,
	resolveLanguagePair,
	resolveViewerLanguagePair,
	setStoredLanguagePair,
} from "@/lib/viewer-preferences";

type Selection = { slug: string; pair: LanguagePair };

function subscribeNoop(): () => void {
	return () => {};
}

function getHydratedClientSnapshot(): boolean {
	return true;
}

function getHydratedServerSnapshot(): boolean {
	return false;
}

function serverFallbackLanguagePair(
	audienceLanguages: readonly string[],
	mode: "operator" | "viewer",
): LanguagePair {
	const first = audienceLanguages[0] ?? "en";

	if (mode === "operator" && audienceLanguages.length >= 2) {
		return [first, audienceLanguages[1]];
	}

	return [first];
}

export function useLanguagePairPreference(
	slug: string,
	audienceLanguages: string[],
	mode: "operator" | "viewer",
) {
	const [selection, setSelection] = useState<Selection | null>(null);

	const hydrated = useSyncExternalStore(
		subscribeNoop,
		getHydratedClientSnapshot,
		getHydratedServerSnapshot,
	);

	const selectedPair =
		selection?.slug === slug &&
		isLanguagePairAvailable(selection.pair, audienceLanguages)
			? selection.pair
			: null;

	const languagePair =
		audienceLanguages.length === 0
			? null
			: (selectedPair ??
				(!hydrated
					? serverFallbackLanguagePair(audienceLanguages, mode)
					: mode === "viewer"
						? resolveViewerLanguagePair(slug, audienceLanguages)
						: resolveLanguagePair(slug, audienceLanguages)));

	const changeLanguagePair = (next: LanguagePair) => {
		setSelection({ slug, pair: next });
		setStoredLanguagePair(slug, next);
	};

	return { languagePair, changeLanguagePair };
}
