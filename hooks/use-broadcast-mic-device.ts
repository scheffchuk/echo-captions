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
	const [selection, setSelection] = useState<{
		slug: string;
		deviceId: string;
	} | null>(null);

	const defaultDeviceId = audioDevices.devices[0]?.deviceId || "";

	const preferredDeviceId =
		(selection?.slug === slug ? selection.deviceId : "") ||
		getStoredMicDevice(slug) ||
		"";

	const deviceId =
		audioDevices.loading || audioDevices.error
			? preferredDeviceId
			: audioDevices.devices.some(
						(device) => device.deviceId === preferredDeviceId,
					)
				? preferredDeviceId
				: defaultDeviceId;

	useEffect(() => {
		if (audioDevices.loading || audioDevices.error) return;

		if (!deviceId) return;

		if (getStoredMicDevice(slug) === deviceId) return;
		setStoredMicDevice(slug, deviceId);
	}, [audioDevices.error, audioDevices.loading, deviceId, slug]);

	const handleDeviceChange = (nextDeviceId: string) => {
		setSelection({ slug, deviceId: nextDeviceId });
		setStoredMicDevice(slug, nextDeviceId);
	};

	return { deviceId, handleDeviceChange };
}
