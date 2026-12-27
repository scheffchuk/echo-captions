import { useEffect, useState } from "react";
import {
	getStoredMicDevice,
	setStoredMicDevice,
} from "@/lib/broadcast-preferences";

type AudioDeviceListState = {
	devices: ReadonlyArray<{ deviceId: string }>;
	loading: boolean;
	error: string | null;
};

export function useBroadcastMicDevice(
	slug: string,
	audioDevices: AudioDeviceListState,
) {
	const [resolved, setResolved] = useState<{
		slug: string;
		deviceId: string;
	} | null>(null);

	const currentDeviceId = resolved?.slug === slug ? resolved.deviceId : "";
	const defaultDeviceId = audioDevices.devices[0]?.deviceId || "";
	let deviceId = currentDeviceId;

	if (!audioDevices.loading && !audioDevices.error) {
		const preferredDeviceId = currentDeviceId || getStoredMicDevice(slug) || "";

		deviceId = audioDevices.devices.some(
			(device) => device.deviceId === preferredDeviceId,
		)
			? preferredDeviceId
			: defaultDeviceId;
	}

	if (
		!audioDevices.loading &&
		!audioDevices.error &&
		deviceId !== currentDeviceId
	) {
		setResolved({ slug, deviceId });
	}

	useEffect(() => {
		if (audioDevices.loading || audioDevices.error) return;

		if (resolved?.slug !== slug) return;

		if (getStoredMicDevice(slug) === (deviceId || null)) return;
		setStoredMicDevice(slug, deviceId);
	}, [
		audioDevices.error,
		audioDevices.loading,
		deviceId,
		resolved?.slug,
		slug,
	]);

	const handleDeviceChange = (nextDeviceId: string) => {
		setResolved({ slug, deviceId: nextDeviceId });
		setStoredMicDevice(slug, nextDeviceId);
	};

	return { deviceId, handleDeviceChange };
}
