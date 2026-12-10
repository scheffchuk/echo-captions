// @vitest-environment jsdom

import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	getStoredHighContrast,
	getStoredLanguagePair,
	getStoredTextSize,
	nearestViewerTextSizeStep,
	resolveLanguagePair,
	resolveViewerLanguagePair,
	setStoredHighContrast,
	setStoredTextSize,
} from "@/lib/viewer-preferences";

const languagePairKey = "echo-viewer-langs:conference";

const textSizeKey = "echo-viewer-text-size";

const highContrastKey = "echo-viewer-high-contrast";

describe("viewer preferences", () => {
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

	it("decodes valid language and widened text-size preferences", () => {
		localStorage.setItem(languagePairKey, JSON.stringify(["ja", "en"]));
		setStoredTextSize(2);

		expect(getStoredLanguagePair("conference")).toEqual(["ja", "en"]);
		expect(getStoredTextSize()).toBe(2);

		setStoredTextSize(0.7);
		expect(getStoredTextSize()).toBe(0.7);
	});

	it.each([
		"",
		"not-json",
		JSON.stringify([]),
		JSON.stringify(["ja", "ja"]),
		JSON.stringify(["ja", 42]),
	])("removes a malformed optional language preference: %s", (stored) => {
		localStorage.setItem(languagePairKey, stored);

		expect(getStoredLanguagePair("conference")).toBeNull();
		expect(localStorage.getItem(languagePairKey)).toBeNull();
	});

	it.each([
		resolveLanguagePair,
		resolveViewerLanguagePair,
	])("removes a stored pair that is no longer offered", (resolve) => {
		localStorage.setItem(languagePairKey, JSON.stringify(["ja", "en"]));

		resolve("conference", ["de"]);

		expect(localStorage.getItem(languagePairKey)).toBeNull();
	});

	it.each([
		"not-a-number",
		"Infinity",
		"0.6",
		"2.1",
	])("removes a malformed optional text-size preference: %s", (stored) => {
		localStorage.setItem(textSizeKey, stored);

		expect(getStoredTextSize()).toBe(1);
		expect(localStorage.getItem(textSizeKey)).toBeNull();
	});

	it("snaps arbitrary text sizes to the nearest viewer step", () => {
		expect(nearestViewerTextSizeStep(0.7)).toBe(0.7);
		expect(nearestViewerTextSizeStep(0.8)).toBe(0.7);
		expect(nearestViewerTextSizeStep(1.1)).toBe(1);
		expect(nearestViewerTextSizeStep(1.3)).toBe(1.4);
		expect(nearestViewerTextSizeStep(1.8)).toBe(2);
	});

	it("persists and validates the high-contrast preference", () => {
		expect(getStoredHighContrast()).toBe(false);

		setStoredHighContrast(true);
		expect(getStoredHighContrast()).toBe(true);

		setStoredHighContrast(false);
		expect(getStoredHighContrast()).toBe(false);

		localStorage.setItem(highContrastKey, "maybe");
		expect(getStoredHighContrast()).toBe(false);
		expect(localStorage.getItem(highContrastKey)).toBeNull();
	});
});
