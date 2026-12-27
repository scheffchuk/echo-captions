// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLiveRealtimeConnection } from "@/hooks/use-realtime-connection";
import type { ScribeServerMessage } from "@/lib/scribe-realtime";
import { testId } from "@/test/ids";

class ControlledWebSocket extends EventTarget {
	static CONNECTING = 0;
	static OPEN = 1;
	static CLOSING = 2;
	static CLOSED = 3;
	static instances: ControlledWebSocket[] = [];
	readonly url: string;
	readonly sent: string[] = [];
	readyState = ControlledWebSocket.CONNECTING;
	acknowledgeClose = true;
	constructor(url: string) {
		super();
		this.url = url;
		ControlledWebSocket.instances.push(this);
	}
	send(data: string) {
		this.sent.push(data);
	}
	close() {
		this.readyState = ControlledWebSocket.CLOSING;

		if (this.acknowledgeClose) this.finishClose();
	}
	open() {
		this.readyState = ControlledWebSocket.OPEN;
		this.dispatchEvent(new Event("open"));
	}
	receive(payload: ScribeServerMessage) {
		this.dispatchEvent(
			new MessageEvent("message", { data: JSON.stringify(payload) }),
		);
	}
	finishClose() {
		this.readyState = ControlledWebSocket.CLOSED;
		this.dispatchEvent(new CloseEvent("close", { code: 1000, wasClean: true }));
	}
}

class ControlledAudioNode {
	port = { onmessage: null, postMessage: () => {} };
	connect() {}
	disconnect() {}
}

class ControlledAudioContext {
	sampleRate = 16_000;
	state = "running";
	audioWorklet = { addModule: async () => {} };
	createMediaStreamSource() {
		return new ControlledAudioNode();
	}
	async close() {}
}

function microphone() {
	const stop = vi.fn();
	const track = { stop, getSettings: () => ({ sampleRate: 16_000 }) };

	return {
		stop,
		stream: { getAudioTracks: () => [track], getTracks: () => [track] },
	};
}

function deferred<A>() {
	let resolve!: (value: A) => void;

	const promise = new Promise<A>((res) => {
		resolve = res;
	});

	return { promise, resolve };
}

beforeEach(() => {
	ControlledWebSocket.instances = [];
	vi.stubGlobal("WebSocket", ControlledWebSocket);
	vi.stubGlobal("AudioContext", ControlledAudioContext);
	vi.stubGlobal("AudioWorkletNode", ControlledAudioNode);

	class ControlledURL extends URL {
		static createObjectURL() {
			return "blob:scribe-worklet";
		}
		static revokeObjectURL() {}
	}

	vi.stubGlobal("URL", ControlledURL);
	vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

function mountNativeRealtime() {
	const getScribeToken = vi.fn(async () => ({ token: "test-token" }));

	return renderHook(() =>
		useLiveRealtimeConnection({
			sessionId: testId("sessions", "native-session"),
			deviceId: "mic",
			getScribeToken,
		}),
	);
}

async function openConnection(
	recording: ReturnType<typeof mountNativeRealtime>,
) {
	let connecting!: ReturnType<typeof recording.result.current.connect>;
	act(() => {
		connecting = recording.result.current.connect();
	});
	await act(async () => {});
	const socket = ControlledWebSocket.instances.at(-1);

	if (!socket) throw new Error("Native SDK did not create a socket");
	await act(async () => {
		socket.open();
		await connecting;
	});

	return socket;
}

describe("native Scribe recording lifetime", () => {
	it("waits for the old native close event before opening another connection after timeout", async () => {
		vi.useFakeTimers();
		vi.stubGlobal("navigator", {
			mediaDevices: { getUserMedia: async () => microphone().stream },
		});
		const recording = mountNativeRealtime();
		const socket = await openConnection(recording);
		socket.acknowledgeClose = false;
		let disconnecting!: ReturnType<typeof recording.result.current.disconnect>;
		act(() => {
			disconnecting = recording.result.current.disconnect();
		});
		const closed = disconnecting.catch((cause) => cause);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(2_000);
			await closed;
		});
		let reconnecting!: ReturnType<typeof recording.result.current.connect>;
		act(() => {
			reconnecting = recording.result.current.connect();
		});
		const retried = reconnecting.catch(() => false);
		await act(async () => {});
		expect(ControlledWebSocket.instances).toHaveLength(1);
		await expect(retried).resolves.toBe(false);
		act(() => socket.finishClose());
		await openConnection(recording);
		expect(ControlledWebSocket.instances).toHaveLength(2);
		recording.unmount();
	});
	it("releases microphone tracks acquired after the mounted owner departs", async () => {
		const acquired = deferred<ReturnType<typeof microphone>["stream"]>();
		const getUserMedia = vi.fn(() => acquired.promise);
		vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
		const recording = mountNativeRealtime();
		await openConnection(recording);
		expect(getUserMedia).toHaveBeenCalledTimes(1);
		recording.unmount();
		const media = microphone();
		await act(async () => {
			acquired.resolve(media.stream);
		});
		expect(media.stop).toHaveBeenCalledTimes(1);
	});

	it("connects to scribe_v3_live with turn prediction, multilingual mode, diarization, and live update_keyterms", async () => {
		vi.stubGlobal("navigator", {
			mediaDevices: { getUserMedia: async () => microphone().stream },
		});

		const onCommit = vi.fn();
		const onCommitMetadata = vi.fn();
		const onSpeakersUpdate = vi.fn();
		const getScribeToken = vi.fn(async () => ({ token: "test-token" }));

		const { result, rerender, unmount } = renderHook(
			({ keyterms }: { keyterms: string[] }) =>
				useLiveRealtimeConnection({
					sessionId: testId("sessions", "v3-session"),
					deviceId: "mic",
					onCommit,
					onCommitMetadata,
					onSpeakersUpdate,
					connectConfig: {
						keyterms,
						keytermLibrary: ["Convex", "TanStack"],
					},
					getScribeToken,
				}),
			{ initialProps: { keyterms: ["ElevenLabs"] } },
		);

		let connecting!: ReturnType<typeof result.current.connect>;
		act(() => {
			connecting = result.current.connect();
		});
		await act(async () => {});
		const socket = ControlledWebSocket.instances.at(-1);

		if (!socket) throw new Error("Expected WebSocket");

		const parsed = new URL(socket.url);
		expect(parsed.searchParams.get("model_id")).toBe("scribe_v3_live");
		expect(parsed.searchParams.get("commit_strategy")).toBe("turn_prediction");
		expect(parsed.searchParams.get("language_code")).toBeNull();
		expect(parsed.searchParams.getAll("secondary_languages")).toEqual([]);
		expect(parsed.searchParams.get("multilang_mode")).toBe("true");
		expect(parsed.searchParams.get("diarize")).toBe("true");
		expect(parsed.searchParams.get("infer_speaker_names")).toBe("true");
		expect(parsed.searchParams.getAll("keyterms")).toEqual(["ElevenLabs"]);

		await act(async () => {
			socket.open();
			await connecting;
		});

		rerender({ keyterms: ["ElevenLabs", "Scribe"] });
		expect(
			socket.sent.some((frame) => {
				const data = JSON.parse(frame);

				return (
					data.message_type === "update_keyterms" &&
					Array.isArray(data.keyterms) &&
					data.keyterms.length === 2
				);
			}),
		).toBe(true);

		act(() => {
			socket.receive({
				message_type: "partial_transcript",
				text: "Hi I'm Dana",
				turn_probability: 0.25,
				words: [{ text: "Hi", type: "word", speaker_id: "speaker_1" }],
			});
		});
		expect(result.current.partialSpeakerLabel).toBe("Speaker 2");
		expect(result.current.turnProbability).toBe(0.25);

		act(() => {
			socket.receive({
				message_type: "committed_transcript",
				segment_index: 0,
				text: "Hi, I'm Dana Kim.",
			});
			socket.receive({
				message_type: "committed_transcript_with_timestamps",
				text: "Hi, I'm Dana Kim.",
				language_code: "eng",
				words: [],
			});
		});

		expect(onCommit).not.toHaveBeenCalled();

		act(() => {
			socket.receive({
				message_type: "diarized_transcript",
				segment_index: 0,
				text: "Hi, I'm Dana Kim.",
				words: [{ text: "Hi,", type: "word", speaker_id: "speaker_1" }],
			});
			socket.receive({
				message_type: "speakers_merged",
				from_speaker_id: "speaker_1",
				to_speaker_id: "speaker_0",
			});
			socket.receive({
				message_type: "speaker_names",
				speaker_names: { speaker_0: "Dana Kim" },
			});
		});

		expect(onCommit).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				sourceText: "Hi, I'm Dana Kim.",
				sourceLanguage: "en",
				speakerId: "speaker_1",
			}),
		);
		expect(onCommitMetadata).not.toHaveBeenCalled();
		expect(onSpeakersUpdate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				aliases: { speaker_1: "speaker_0" },
				names: { speaker_0: "Dana Kim" },
			}),
		);

		unmount();
	});

	it("splits a multi-speaker diarized commit into one commit per speaker turn and remaps entities", async () => {
		vi.stubGlobal("navigator", {
			mediaDevices: { getUserMedia: async () => microphone().stream },
		});

		const onCommit = vi.fn();
		const onCommitMetadata = vi.fn();
		const getScribeToken = vi.fn(async () => ({ token: "test-token" }));

		const { result, unmount } = renderHook(() =>
			useLiveRealtimeConnection({
				sessionId: testId("sessions", "multi-speaker-session"),
				deviceId: "mic",
				onCommit,
				onCommitMetadata,
				connectConfig: {
					speechConfig: {
						entityDetection: "pii",
					},
				},
				getScribeToken,
			}),
		);

		let connecting!: ReturnType<typeof result.current.connect>;
		act(() => {
			connecting = result.current.connect();
		});
		await act(async () => {});
		const socket = ControlledWebSocket.instances.at(-1);

		if (!socket) throw new Error("Expected WebSocket");

		await act(async () => {
			socket.open();
			await connecting;
		});

		const rawText = "I'm Dana Kim. Reach me at dana@example.com.";

		act(() => {
			socket.receive({
				message_type: "committed_transcript",
				segment_index: 0,
				text: rawText,
			});
			socket.receive({
				message_type: "committed_transcript_with_timestamps",
				text: rawText,
				language_code: "eng",
				words: [],
			});
			socket.receive({
				message_type: "diarized_transcript",
				segment_index: 0,
				text: rawText,
				words: [
					{ text: "I'm", type: "word", speaker_id: "speaker_0" },
					{ text: " ", type: "spacing", speaker_id: "speaker_0" },
					{ text: "Dana", type: "word", speaker_id: "speaker_0" },
					{ text: " ", type: "spacing", speaker_id: "speaker_0" },
					{ text: "Kim.", type: "word", speaker_id: "speaker_0" },
					{ text: " ", type: "spacing", speaker_id: "speaker_0" },
					{ text: "Reach", type: "word", speaker_id: "speaker_1" },
					{ text: " ", type: "spacing", speaker_id: "speaker_1" },
					{ text: "me", type: "word", speaker_id: "speaker_1" },
					{ text: " ", type: "spacing", speaker_id: "speaker_1" },
					{ text: "at", type: "word", speaker_id: "speaker_1" },
					{ text: " ", type: "spacing", speaker_id: "speaker_1" },
					{ text: "dana@example.com.", type: "word", speaker_id: "speaker_1" },
				],
			});
		});

		expect(onCommit).toHaveBeenCalledTimes(2);
		const firstCommit = onCommit.mock.calls[0]?.[0];
		const secondCommit = onCommit.mock.calls[1]?.[0];

		expect(firstCommit).toMatchObject({
			sourceText: "I'm Dana Kim.",
			sourceLanguage: "en",
			speakerId: "speaker_0",
		});
		expect(secondCommit).toMatchObject({
			sourceText: "Reach me at dana@example.com.",
			sourceLanguage: "en",
			speakerId: "speaker_1",
		});
		expect(firstCommit?.commitId).not.toBe(secondCommit?.commitId);

		act(() => {
			socket.receive({
				message_type: "committed_transcript_entities",
				text: rawText,
				entities: [
					{
						text: "Dana Kim",
						entity_type: "name",
						start_char: 4,
						end_char: 12,
					},
					{
						text: "dana@example.com",
						entity_type: "email_address",
						start_char: 26,
						end_char: 42,
					},
				],
			});
		});

		expect(onCommitMetadata).toHaveBeenCalledTimes(2);
		expect(onCommitMetadata).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				commitId: firstCommit?.commitId,
				entities: [
					{
						text: "Dana Kim",
						entityType: "name",
						startChar: 4,
						endChar: 12,
					},
				],
			}),
		);
		expect(onCommitMetadata).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				commitId: secondCommit?.commitId,
				entities: [
					{
						text: "dana@example.com",
						entityType: "email_address",
						startChar: 12,
						endChar: 28,
					},
				],
			}),
		);

		unmount();
	});

	it("flushes pending diarized commits on disconnect and after timeout with late metadata fallback", async () => {
		vi.useFakeTimers();
		vi.stubGlobal("navigator", {
			mediaDevices: { getUserMedia: async () => microphone().stream },
		});

		const onCommit = vi.fn();
		const onCommitMetadata = vi.fn();
		const getScribeToken = vi.fn(async () => ({ token: "test-token" }));

		const { result, unmount } = renderHook(() =>
			useLiveRealtimeConnection({
				sessionId: testId("sessions", "fallback-session"),
				deviceId: "mic",
				onCommit,
				onCommitMetadata,
				getScribeToken,
			}),
		);

		let connecting!: ReturnType<typeof result.current.connect>;
		act(() => {
			connecting = result.current.connect();
		});
		await act(async () => {});
		const socket = ControlledWebSocket.instances.at(-1);

		if (!socket) throw new Error("Expected WebSocket");

		await act(async () => {
			socket.open();
			await connecting;
		});

		act(() => {
			socket.receive({
				message_type: "committed_transcript",
				segment_index: 0,
				text: "First line without diarization yet.",
			});
			socket.receive({
				message_type: "committed_transcript_with_timestamps",
				text: "First line without diarization yet.",
				language_code: "eng",
				words: [],
			});
		});
		expect(onCommit).not.toHaveBeenCalled();

		await act(async () => {
			await vi.advanceTimersByTimeAsync(1_500);
		});

		expect(onCommit).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				sourceText: "First line without diarization yet.",
			}),
		);
		const timedOutCommitId = onCommit.mock.calls[0]?.[0]?.commitId;

		act(() => {
			socket.receive({
				message_type: "diarized_transcript",
				segment_index: 0,
				text: "First line without diarization yet.",
				words: [{ text: "First", type: "word", speaker_id: "speaker_0" }],
			});
		});

		expect(onCommitMetadata).toHaveBeenCalledWith(
			expect.objectContaining({
				commitId: timedOutCommitId,
				speakerId: "speaker_0",
			}),
		);

		act(() => {
			socket.receive({
				message_type: "committed_transcript",
				segment_index: 1,
				text: "Closing line.",
			});
			socket.receive({
				message_type: "committed_transcript_with_timestamps",
				text: "Closing line.",
				language_code: "eng",
				words: [],
			});
		});
		expect(onCommit).toHaveBeenCalledTimes(1);

		await act(async () => {
			await result.current.disconnect();
		});

		expect(onCommit).toHaveBeenCalledTimes(2);
		expect(onCommit.mock.calls[1]?.[0]).toMatchObject({
			sourceText: "Closing line.",
		});

		unmount();
	});

	it("waits for redacted_transcript before emitting commits when entity redaction is active", async () => {
		vi.stubGlobal("navigator", {
			mediaDevices: { getUserMedia: async () => microphone().stream },
		});

		const onCommit = vi.fn();
		const getScribeToken = vi.fn(async () => ({ token: "test-token" }));

		const { result, unmount } = renderHook(() =>
			useLiveRealtimeConnection({
				sessionId: testId("sessions", "redact-session"),
				deviceId: "mic",
				onCommit,
				connectConfig: {
					speechConfig: {
						entityRedaction: "pii",
						entityRedactionMode: "enumerated_entity_type",
					},
				},
				getScribeToken,
			}),
		);

		let connecting!: ReturnType<typeof result.current.connect>;
		act(() => {
			connecting = result.current.connect();
		});
		await act(async () => {});
		const socket = ControlledWebSocket.instances.at(-1);

		if (!socket) throw new Error("Expected WebSocket");

		await act(async () => {
			socket.open();
			await connecting;
		});

		act(() => {
			socket.receive({
				message_type: "committed_transcript",
				segment_index: 0,
				text: "My email is dana@example.com.",
			});
			socket.receive({
				message_type: "committed_transcript_with_timestamps",
				text: "My email is dana@example.com.",
				language_code: "eng",
				words: [],
			});
			socket.receive({
				message_type: "diarized_transcript",
				segment_index: 0,
				text: "My email is dana@example.com.",
				words: [
					{ text: "My", type: "word", speaker_id: "speaker_0" },
					{ text: " ", type: "spacing", speaker_id: "speaker_0" },
					{ text: "email", type: "word", speaker_id: "speaker_0" },
					{ text: " ", type: "spacing", speaker_id: "speaker_0" },
					{ text: "is", type: "word", speaker_id: "speaker_1" },
					{ text: " ", type: "spacing", speaker_id: "speaker_1" },
					{ text: "dana@example.com.", type: "word", speaker_id: "speaker_1" },
				],
			});
		});

		expect(onCommit).not.toHaveBeenCalled();

		act(() => {
			socket.receive({
				message_type: "redacted_transcript",
				text: "My email is dana@example.com.",
				redacted_text: "My email is [EMAIL_ADDRESS_1].",
			});
		});

		expect(onCommit).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				sourceText: "My email is [EMAIL_ADDRESS_1].",
				speakerId: "speaker_0",
			}),
		);

		unmount();
	});

	it("allows reconnecting after a failed WebSocket handshake where readyState is already CLOSED before close fires", async () => {
		const mic = microphone();
		vi.stubGlobal("navigator", {
			mediaDevices: { getUserMedia: async () => mic.stream },
		});

		const { result, unmount } = renderHook(() =>
			useLiveRealtimeConnection({
				sessionId: testId("sessions", "session-retry-after-close"),
				deviceId: "mic-1",
				onCommit: vi.fn(),
				onError: vi.fn(),
				getScribeToken: vi.fn(async () => ({ token: "tok-retry" })),
			}),
		);

		let firstConnect!: ReturnType<typeof result.current.connect>;
		act(() => {
			firstConnect = result.current.connect();
		});
		await act(async () => {});

		const failedSocket = ControlledWebSocket.instances.at(-1);

		if (!failedSocket) throw new Error("Expected initial WebSocket");

		await act(async () => {
			failedSocket.readyState = ControlledWebSocket.CLOSED;
			failedSocket.dispatchEvent(new Event("error"));
			await Promise.resolve();
			await Promise.resolve();
			failedSocket.dispatchEvent(
				new CloseEvent("close", { code: 1006, wasClean: false }),
			);
			await expect(firstConnect).rejects.toThrow(
				"Realtime transcription failed",
			);
		});

		let secondConnect!: ReturnType<typeof result.current.connect>;
		act(() => {
			secondConnect = result.current.connect();
		});
		await act(async () => {});

		expect(ControlledWebSocket.instances).toHaveLength(2);
		const retrySocket = ControlledWebSocket.instances.at(-1);

		if (!retrySocket) throw new Error("Expected retry WebSocket");

		await act(async () => {
			retrySocket.open();
			expect(await secondConnect).toBe(2);
		});

		unmount();
	});
});
