import { useCallback, useEffect, useRef, useState } from "react";
import {
	type ScribeConnectOptions,
	ScribeRealtimeConnection,
	type ScribeRealtimeListeners,
} from "@/lib/scribe-realtime";

export type ScribeStatus =
	| "disconnected"
	| "connecting"
	| "connected"
	| "transcribing"
	| "error";

export type ScribeHookBaseOptions = Omit<ScribeConnectOptions, "token">;

export type ScribeConnectOverrides = Partial<ScribeConnectOptions> & {
	token: string;
};

export type ScribeV3Handle = {
	status: ScribeStatus;
	partialTranscript: string;
	isConnected: boolean;
	connect: (overrides: ScribeConnectOverrides) => Promise<void>;
	disconnect: () => void;
	clearTranscripts: () => void;
	updateKeyterms: (keyterms: readonly string[]) => boolean;
	getConnection: () => { close: () => void } | null;
	registerHandlers: (handlers: ScribeRealtimeListeners) => () => void;
};

export function useScribeV3(
	baseOptions: ScribeHookBaseOptions,
): ScribeV3Handle {
	const [status, setStatus] = useState<ScribeStatus>("disconnected");
	const [partialTranscript, setPartialTranscript] = useState("");
	const connectionRef = useRef<ScribeRealtimeConnection | null>(null);
	const internalUnsubscribeRef = useRef<(() => void) | null>(null);
	const optionsRef = useRef(baseOptions);

	useEffect(() => {
		optionsRef.current = baseOptions;
	});

	const clearTranscripts = useCallback(() => {
		setPartialTranscript("");
	}, []);

	const disconnect = useCallback(() => {
		const current = connectionRef.current;

		if (!current) {
			setStatus("disconnected");
			setPartialTranscript("");

			return;
		}

		current.close();
		setPartialTranscript("");
	}, []);

	const connect = useCallback(async (overrides: ScribeConnectOverrides) => {
		if (connectionRef.current) {
			connectionRef.current.close();
		}

		const merged: ScribeConnectOptions = {
			...optionsRef.current,
			...overrides,
			microphone:
				optionsRef.current.microphone || overrides.microphone
					? {
							...optionsRef.current.microphone,
							...overrides.microphone,
						}
					: undefined,
		};

		setStatus("connecting");
		setPartialTranscript("");

		const connection = new ScribeRealtimeConnection(merged);
		connectionRef.current = connection;

		internalUnsubscribeRef.current?.();
		// react-doctor-disable-next-line react-doctor/effect-needs-cleanup -- Unsubscribe handle is stored in internalUnsubscribeRef and released on reconnect, onClose, and unmount.
		internalUnsubscribeRef.current = connection.subscribe({
			onOpen: () => {
				if (connectionRef.current === connection) {
					setStatus("connected");
				}
			},
			onSessionStarted: () => {
				if (connectionRef.current === connection) {
					setStatus("transcribing");
				}
			},
			onPartialTranscript: (data) => {
				if (connectionRef.current === connection) {
					setPartialTranscript(data.text);
				}
			},
			onCommittedTranscript: () => {
				if (connectionRef.current === connection) {
					setPartialTranscript("");
				}
			},
			onCommittedTranscriptWithTimestamps: () => {
				if (connectionRef.current === connection) {
					setPartialTranscript("");
				}
			},
			onError: () => {
				if (connectionRef.current === connection) {
					setStatus("error");
				}
			},
			onClose: () => {
				if (connectionRef.current === connection) {
					connectionRef.current = null;
					internalUnsubscribeRef.current?.();
					internalUnsubscribeRef.current = null;
					setStatus("disconnected");
					setPartialTranscript("");
				}
			},
		});
	}, []);

	const updateKeyterms = useCallback((keyterms: readonly string[]) => {
		const current = connectionRef.current;

		if (!current) return false;

		return current.updateKeyterms(keyterms);
	}, []);

	const getConnection = useCallback(() => connectionRef.current, []);

	const registerHandlers = useCallback((handlers: ScribeRealtimeListeners) => {
		const current = connectionRef.current;

		if (!current) return () => {};

		return current.subscribe(handlers);
	}, []);

	useEffect(() => {
		return () => {
			internalUnsubscribeRef.current?.();
			internalUnsubscribeRef.current = null;
			connectionRef.current?.close();
			connectionRef.current = null;
		};
	}, []);

	return {
		status,
		partialTranscript,
		isConnected: status === "connected" || status === "transcribing",
		connect,
		disconnect,
		clearTranscripts,
		updateKeyterms,
		getConnection,
		registerHandlers,
	};
}
