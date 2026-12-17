import { Cause, Effect, Exit, Option, Stream } from "effect";
import { ChevronsUpDown, Mic } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	createMicrophoneDeviceStream,
	getBrowserMediaDevices,
	type MicrophoneDeviceSnapshot,
	type MicrophoneError,
	requestMicrophonePermission,
	unsupportedMicrophoneError,
} from "@/hooks/microphone-devices";
import { cn } from "@/lib/utils";

const UNSUPPORTED_MICROPHONE_ERROR = unsupportedMicrophoneError();

export function MicSelector({
	value,
	onValueChange,
	disabled,
	className,
	onError,
}: {
	value?: string;
	onValueChange?: (deviceId: string) => void;
	disabled?: boolean;
	className?: string;
	onError?: (message: string) => void;
}) {
	const [internalDevice, setInternalDevice] = useState(value ?? "");
	const selectedDevice = value !== undefined ? value : internalDevice;

	const syncSelectedDevice = (
		nextDevices: ReadonlyArray<Readonly<{ deviceId: string; label: string; groupId: string }>>,
	) => {
		const defaultDeviceId = nextDevices[0]?.deviceId || "";
		const nextDeviceId = nextDevices.some(
			(device) => device.deviceId === selectedDevice,
		)
			? selectedDevice
			: defaultDeviceId;

		if (nextDeviceId === selectedDevice) return;
		setInternalDevice(nextDeviceId);
		onValueChange?.(nextDeviceId);
	};

	const { devices, loading, error, hasPermission, requestMicrophoneAccess } =
		useAudioDevices(onError, syncSelectedDevice);

	const currentDevice = devices.find((d) => d.deviceId === selectedDevice) ||
		devices[0] || {
			label: loading
				? "Loading..."
				: error
					? "Microphone unavailable"
					: "No microphone",
			deviceId: "",
		};

	const handleDeviceSelect = (deviceId: string) => {
		setInternalDevice(deviceId);
		onValueChange?.(deviceId);
	};

	const handleDropdownOpenChange = (open: boolean) => {
		if (open && !hasPermission && !loading) {
			void requestMicrophoneAccess();
		}
	};

	return (
		<DropdownMenu
			presentation="auto"
			onOpenChange={handleDropdownOpenChange}
		>
			<DropdownMenuTrigger
				disabled={loading || disabled}
				render={
					<Button
						tone="secondary"
						size="sm"
						className={cn("gap-1.5", className)}
						aria-label={`Microphone: ${currentDevice.label}`}
					/>
				}
			>
				<Mic className="size-3.5 shrink-0" />
				<ChevronsUpDown className="size-3 shrink-0 opacity-60" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="center" side="top" className="w-72">
				{loading ? (
					<DropdownMenuItem disabled>Loading devices...</DropdownMenuItem>
				) : error && !onError ? (
					<DropdownMenuItem disabled>{error}</DropdownMenuItem>
				) : devices.length === 0 ? (
					<DropdownMenuItem disabled>No microphones found</DropdownMenuItem>
				) : (
					<DropdownMenuRadioGroup
						value={selectedDevice || null}
						onValueChange={(nextValue) => {
							if (nextValue) {
								handleDeviceSelect(nextValue);
							}
						}}
					>
						{devices.map((device) => (
							<DropdownMenuRadioItem
								key={device.deviceId}
								value={device.deviceId}
								closeOnSelect={false}
							>
								{device.label}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function useAudioDevices(
	onError?: (message: string) => void,
	onDevicesChange?: (
		devices: ReadonlyArray<
			Readonly<{ deviceId: string; label: string; groupId: string }>
		>,
	) => void,
) {
	const mediaDevices = useMemo(getBrowserMediaDevices, []);
	const [snapshot, setSnapshot] = useState<MicrophoneDeviceSnapshot>();

	const [permissionError, setPermissionError] =
		useState<MicrophoneError | null>(null);

	const [permissionWaiting, setPermissionWaiting] = useState(false);
	const [hasPermission, setHasPermission] = useState(false);
	const [fatalError, setFatalError] = useState<{ cause: unknown } | null>(null);
	const lifecycleGeneration = useRef(0);
	const permissionRequests = useRef(new Set<AbortController>());

	const handleStreamSnapshot = useEffectEvent(
		(nextSnapshot: MicrophoneDeviceSnapshot) => {
			setSnapshot(nextSnapshot);

			if (nextSnapshot.status === "ready") {
				onDevicesChange?.(nextSnapshot.devices);
			} else {
				onError?.(nextSnapshot.error.message);
			}
		},
	);

	useEffect(() => {
		const streamController = new AbortController();
		lifecycleGeneration.current += 1;

		const deviceStream = mediaDevices
			? createMicrophoneDeviceStream(mediaDevices)
			: Stream.succeed<MicrophoneDeviceSnapshot>({
					status: "error",
					error: UNSUPPORTED_MICROPHONE_ERROR,
				});

		const consumeDevices = Stream.runForEach(deviceStream, (nextSnapshot) =>
			Effect.sync(() => {
				if (!streamController.signal.aborted) {
					handleStreamSnapshot(nextSnapshot);
				}
			}),
		);

		void Effect.runPromiseExit(consumeDevices, {
			signal: streamController.signal,
		}).then((exit) => {
			if (
				streamController.signal.aborted ||
				Exit.isSuccess(exit) ||
				Cause.hasInterruptsOnly(exit.cause)
			) {
				return;
			}

			setFatalError({ cause: Cause.squash(exit.cause) });
		});

		return () => {
			lifecycleGeneration.current += 1;
			streamController.abort();

			for (const controller of permissionRequests.current) controller.abort();
			permissionRequests.current.clear();
		};
	}, [mediaDevices]);

	if (fatalError) throw fatalError.cause;

	const devices = snapshot?.status === "ready" ? snapshot.devices : [];

	const enumerationError =
		snapshot?.status === "error" ? snapshot.error : undefined;

	const typedError = permissionError ?? enumerationError ?? null;
	const error = typedError?.message ?? null;
	const loading = snapshot === undefined || permissionWaiting;

	const requestMicrophoneAccess = async () => {
		const generation = lifecycleGeneration.current;
		const controller = new AbortController();
		permissionRequests.current.add(controller);
		setPermissionWaiting(true);
		setPermissionError(null);

		const request = mediaDevices
			? requestMicrophonePermission(mediaDevices)
			: Effect.fail(UNSUPPORTED_MICROPHONE_ERROR);

		const result = await Effect.runPromiseExit(request, {
			signal: controller.signal,
		});

		permissionRequests.current.delete(controller);

		if (
			controller.signal.aborted ||
			generation !== lifecycleGeneration.current
		) {
			return result;
		}

		setPermissionWaiting(false);

		if (Exit.isSuccess(result)) {
			setHasPermission(true);
			setSnapshot({ status: "ready", devices: result.value });
			onDevicesChange?.(result.value);

			return result;
		}

		const typedFailure = Option.getOrUndefined(
			Cause.findErrorOption(result.cause),
		);

		if (typedFailure !== undefined) {
			setHasPermission(false);
			setPermissionError(typedFailure);
			onError?.(typedFailure.message);
		} else if (!Cause.hasInterruptsOnly(result.cause)) {
			setFatalError({ cause: Cause.squash(result.cause) });
		}

		return result;
	};

	return {
		devices,
		loading,
		error,
		errorCause: typedError,
		hasPermission,
		requestMicrophoneAccess,
	};
}
