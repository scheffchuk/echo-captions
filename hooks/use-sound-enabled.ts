import { useSyncExternalStore } from "react";
import { onSoundChange, soundEnabled } from "@/lib/sound";

const getServerSoundEnabled = () => true;

export function useSoundEnabled(): boolean {
	return useSyncExternalStore(
		onSoundChange,
		soundEnabled,
		getServerSoundEnabled,
	);
}
