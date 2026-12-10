// @vitest-environment jsdom

import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	getStoredMicDevice,
	getStoredPanelOpen,
	setStoredPanelOpen,
} from "@/lib/broadcast-preferences";

const microphoneKey = "echo-broadcast-mic:conference";

const panelOpenKey = "echo-broadcast-panel-open";

describe("broadcast preferences", () => {
	beforeAll(() => {
		const values = new Map<string, string>();
		Object.defineProperty(globalThis, "localStorage", {
			configurable: true,
			value: {
				clear: () => values.clear(),
				getItem: (key: string) => values.get(key) ?? null,
				removeItem: (key: string) => values.delete(key),
				setItem: (key: string, value: string) => values.set(key, value),
			},
		});
	});

	beforeEach(() => localStorage.clear());

	it("decodes a valid microphone preference", () => {
		localStorage.setItem(microphoneKey, "microphone-1");

		expect(getStoredMicDevice("conference")).toBe("microphone-1");
	});

	it("removes a malformed optional microphone preference", () => {
		localStorage.setItem(microphoneKey, "");

		expect(getStoredMicDevice("conference")).toBeNull();
		expect(localStorage.getItem(microphoneKey)).toBeNull();
	});

	it("defaults panel open state to true and remembers collapsed preference", () => {
		expect(getStoredPanelOpen()).toBe(true);

		setStoredPanelOpen(false);
		expect(localStorage.getItem(panelOpenKey)).toBe("false");
		expect(getStoredPanelOpen()).toBe(false);

		setStoredPanelOpen(true);
		expect(localStorage.getItem(panelOpenKey)).toBe("true");
		expect(getStoredPanelOpen()).toBe(true);
	});

	it("clears a malformed panel open preference and falls back to open", () => {
		localStorage.setItem(panelOpenKey, "maybe");

		expect(getStoredPanelOpen()).toBe(true);
		expect(localStorage.getItem(panelOpenKey)).toBeNull();
	});
});
