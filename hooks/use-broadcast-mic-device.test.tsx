// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { useBroadcastMicDevice } from "@/hooks/use-broadcast-mic-device";
import {
	getStoredMicDevice,
	setStoredMicDevice,
} from "@/lib/broadcast-preferences";

describe("useBroadcastMicDevice", () => {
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

	beforeEach(() => {
		localStorage.clear();
	});

	afterEach(() => {
		localStorage.clear();
	});

	it("returns empty deviceId while devices are loading or permission is pending even with a stored mic", () => {
		setStoredMicDevice("demo", "usb");

		const { result } = renderHook(() =>
			useBroadcastMicDevice("demo", {
				devices: [],
				loading: true,
				error: null,
			}),
		);

		expect(result.current.deviceId).toBe("");
	});

	it("returns empty deviceId when microphone permission is denied even with a stored mic", () => {
		setStoredMicDevice("demo", "usb");

		const { result } = renderHook(() =>
			useBroadcastMicDevice("demo", {
				devices: [],
				loading: false,
				error: "Permission denied",
			}),
		);

		expect(result.current.deviceId).toBe("");
	});

	it("restores stored mic once enumerated and keeps it across transient reloads", () => {
		setStoredMicDevice("demo", "usb");

		type MicProps = {
			devices: Array<{ deviceId: string }>;
			loading: boolean;
			error: string | null;
		};

		const initialProps: MicProps = {
			devices: [],
			loading: true,
			error: null,
		};

		const { result, rerender } = renderHook(
			({ devices, loading, error }: MicProps) =>
				useBroadcastMicDevice("demo", { devices, loading, error }),
			{ initialProps },
		);

		expect(result.current.deviceId).toBe("");

		rerender({
			devices: [{ deviceId: "builtin" }, { deviceId: "usb" }],
			loading: false,
			error: null,
		});

		expect(result.current.deviceId).toBe("usb");

		rerender({
			devices: [{ deviceId: "builtin" }, { deviceId: "usb" }],
			loading: true,
			error: null,
		});

		expect(result.current.deviceId).toBe("usb");
	});

	it("persists fallback when a picked mic is unplugged and does not snap back on replug", () => {
		const { result, rerender } = renderHook(
			({ devices }: { devices: Array<{ deviceId: string }> }) =>
				useBroadcastMicDevice("demo", {
					devices,
					loading: false,
					error: null,
				}),
			{
				initialProps: {
					devices: [{ deviceId: "builtin" }, { deviceId: "usb" }],
				},
			},
		);

		act(() => {
			result.current.handleDeviceChange("usb");
		});

		expect(result.current.deviceId).toBe("usb");
		expect(getStoredMicDevice("demo")).toBe("usb");

		rerender({
			devices: [{ deviceId: "builtin" }],
		});

		expect(result.current.deviceId).toBe("builtin");
		expect(getStoredMicDevice("demo")).toBe("builtin");

		rerender({
			devices: [{ deviceId: "builtin" }, { deviceId: "usb" }],
		});

		expect(result.current.deviceId).toBe("builtin");
		expect(getStoredMicDevice("demo")).toBe("builtin");
	});

	it("preserves stored mic across an empty pre-permission device list until permission is granted", () => {
		setStoredMicDevice("demo", "usb");

		type MicProps = {
			devices: Array<{ deviceId: string }>;
			loading: boolean;
			error: string | null;
		};

		const initialProps: MicProps = {
			devices: [],
			loading: true,
			error: null,
		};

		const { result, rerender } = renderHook(
			({ devices, loading, error }: MicProps) =>
				useBroadcastMicDevice("demo", { devices, loading, error }),
			{ initialProps },
		);

		expect(result.current.deviceId).toBe("");

		rerender({
			devices: [],
			loading: false,
			error: null,
		});

		expect(result.current.deviceId).toBe("");
		expect(getStoredMicDevice("demo")).toBe("usb");

		rerender({
			devices: [{ deviceId: "builtin" }, { deviceId: "usb" }],
			loading: false,
			error: null,
		});

		expect(result.current.deviceId).toBe("usb");
		expect(getStoredMicDevice("demo")).toBe("usb");
	});

	it("clears deviceId and stored preference when all mics are unplugged after resolving", () => {
		const { result, rerender } = renderHook(
			({ devices }: { devices: Array<{ deviceId: string }> }) =>
				useBroadcastMicDevice("demo", {
					devices,
					loading: false,
					error: null,
				}),
			{
				initialProps: {
					devices: [{ deviceId: "builtin" }, { deviceId: "usb" }],
				},
			},
		);

		act(() => {
			result.current.handleDeviceChange("usb");
		});

		expect(result.current.deviceId).toBe("usb");
		expect(getStoredMicDevice("demo")).toBe("usb");

		rerender({ devices: [] });

		expect(result.current.deviceId).toBe("");
		expect(getStoredMicDevice("demo")).toBeNull();
	});
});
