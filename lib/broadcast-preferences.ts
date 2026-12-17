const MIC_DEVICE_PREFIX = "echo-broadcast-mic:";

const PANEL_OPEN_KEY = "echo-broadcast-panel-open";

export function getStoredMicDevice(slug: string): string | null {
	if (typeof window === "undefined") return null;
	const key = `${MIC_DEVICE_PREFIX}${slug}`;
	const stored = localStorage.getItem(key);

	if (stored === null) return null;

	if (stored.length > 0) return stored;
	localStorage.removeItem(key);

	return null;
}

export function setStoredMicDevice(slug: string, deviceId: string) {
	if (typeof window === "undefined") return;

	if (deviceId.length === 0) {
		localStorage.removeItem(`${MIC_DEVICE_PREFIX}${slug}`);

		return;
	}

	localStorage.setItem(`${MIC_DEVICE_PREFIX}${slug}`, deviceId);
}

export function getStoredPanelOpen(): boolean {
	if (typeof window === "undefined") return true;
	const stored = localStorage.getItem(PANEL_OPEN_KEY);

	if (stored === null) return true;

	if (stored === "true") return true;

	if (stored === "false") return false;
	localStorage.removeItem(PANEL_OPEN_KEY);

	return true;
}

const panelOpenListeners = new Set<() => void>();

export function subscribePanelOpen(listener: () => void): () => void {
	panelOpenListeners.add(listener);

	if (typeof window === "undefined") {
		return () => {
			panelOpenListeners.delete(listener);
		};
	}

	const onStorage = (event: StorageEvent) => {
		if (event.key === null || event.key === PANEL_OPEN_KEY) {
			listener();
		}
	};

	window.addEventListener("storage", onStorage);

	return () => {
		panelOpenListeners.delete(listener);
		window.removeEventListener("storage", onStorage);
	};
}

export function setStoredPanelOpen(open: boolean) {
	if (typeof window === "undefined") return;
	localStorage.setItem(PANEL_OPEN_KEY, open ? "true" : "false");

	for (const listener of panelOpenListeners) {
		listener();
	}
}
