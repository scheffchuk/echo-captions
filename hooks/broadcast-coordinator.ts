import type { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
	activateCaptureBuffer,
	appendCapture,
	attachCaptureMetadata,
	type CaptureBuffer,
	type CapturedCommit,
	type CapturedEntity,
	type CaptureEvent,
	createCaptureBuffer,
	createRejectedCaptureOwner,
	type RejectedCapture,
	type RejectedCaptureOwner,
	rebaseCaptures,
	removeCapture,
} from "@/hooks/broadcast-capture";
import {
	type BroadcastCommand,
	BroadcastCommandError,
	type BroadcastCommandResult,
	createBroadcastCommandGate,
	DisconnectTimeout,
	ignorePresentedBroadcastError,
	toBroadcastCommandError,
} from "@/hooks/broadcast-model";
import type { OperatorCommitProjection } from "@/lib/operator-commit-feed";
import type { FunctionArgs, FunctionReturnType } from "@/shared/convex-types";
import type { SpeakerAliases, SpeakerNamesMap } from "@/shared/speakers";

export type BroadcastLifecycleStatus =
	| "active"
	| "lost"
	| "stopping"
	| "sealed";

export type BroadcastActivation = Pick<
	FunctionReturnType<typeof api.broadcasts.start>,
	"broadcastId" | "sequence" | "lastCommitOrdinal"
>;

export type BroadcastCommitInput = FunctionArgs<
	typeof api.captions.acceptCommit
>;

export type BroadcastCommitMetadataEvent = {
	generation: number;
	commitId: string;
	speakerId?: string;
	entities?: readonly CapturedEntity[];
};

export type BroadcastSpeakersUpdateEvent = {
	generation: number;
	aliases: SpeakerAliases;
	names: SpeakerNamesMap;
};

type AttachCommitMetadataArgs = {
	sessionId: Id<"sessions">;
	commitId: string;
	speakerId?: string;
	entities?: CapturedEntity[];
};

export type BroadcastCoordinatorAdapters = {
	connect: () => Promise<number | false>;
	disconnect: () => Promise<void>;
	start: (sessionId: Id<"sessions">) => Promise<BroadcastActivation>;
	resume: (broadcastId: Id<"broadcasts">) => Promise<BroadcastActivation>;
	heartbeat: (broadcastId: Id<"broadcasts">) => Promise<void>;
	stop: (args: { broadcastId: Id<"broadcasts"> }) => Promise<{
		lastCommitOrdinal: number;
	}>;
	abandon: (args: { broadcastId: Id<"broadcasts"> }) => Promise<{
		lastCommitOrdinal: number;
	}>;
	acceptCommit: (args: BroadcastCommitInput) => Promise<void>;
	attachCommitMetadata?: (args: {
		sessionId: Id<"sessions">;
		commitId: string;
		speakerId?: string;
		entities?: CapturedEntity[];
	}) => Promise<void>;
	syncSpeakers?: (args: {
		broadcastId: Id<"broadcasts">;
		aliases: SpeakerAliases;
		names: SpeakerNamesMap;
	}) => Promise<void>;
};

export type BroadcastCoordinatorTimers = {
	setInterval: (handler: () => void, timeout: number) => number;
	clearInterval: (id: number) => void;
};

export type BroadcastCoordinatorSnapshot = {
	activeBroadcastId: Id<"broadcasts"> | null;
	optimisticCaptures: readonly OperatorCommitProjection[];
	rejectedCaptures: readonly RejectedCapture[];
	commandResult: {
		waiting: boolean;
		kind: BroadcastCommand["kind"] | null;
		error: unknown | null;
	};
};

type CoordinatorLifecycle =
	| { tag: "idle" }
	| { tag: "starting" }
	| { tag: "active"; activation: BroadcastActivation }
	| { tag: "stopping"; activation: BroadcastActivation }
	| { tag: "abandoning" }
	| { tag: "sealed" };

const HEARTBEAT_INTERVAL_MS = 5_000;

const defaultTimers: BroadcastCoordinatorTimers = {
	setInterval: (handler, timeout) =>
		Number(globalThis.setInterval(handler, timeout)),
	clearInterval: (id) => globalThis.clearInterval(id),
};

function emptySnapshot(): BroadcastCoordinatorSnapshot {
	return {
		activeBroadcastId: null,
		optimisticCaptures: [],
		rejectedCaptures: [],
		commandResult: { waiting: false, kind: null, error: null },
	};
}

export function createBroadcastCoordinator({
	onSnapshot,
	onError,
	timers = defaultTimers,
	rejectedCaptureOwner = createRejectedCaptureOwner(),
}: {
	onSnapshot?: (snapshot: BroadcastCoordinatorSnapshot) => void;
	onError?: (message: string) => void;
	timers?: BroadcastCoordinatorTimers;
	rejectedCaptureOwner?: RejectedCaptureOwner;
} = {}) {
	let adapters: BroadcastCoordinatorAdapters | null = null;
	let recordingAdapters: BroadcastCoordinatorAdapters | null = null;
	let sessionId: Id<"sessions"> | undefined;
	let recoverableBroadcastId: Id<"broadcasts"> | null | undefined;
	let reportError = onError;
	let disposed = false;
	let departing = false;
	let disconnectResult: Promise<PromiseSettledResult<void>> | null = null;
	let lifecycle: CoordinatorLifecycle = { tag: "idle" };
	let realtimeFailed = false;
	let lastAcceptedOrdinal = 0;
	let captureBuffer: CaptureBuffer = createCaptureBuffer();
	let pendingSpeakersUpdate: BroadcastSpeakersUpdateEvent | null = null;
	let heartbeatTimer: number | null = null;
	let heartbeatFailureReported = false;
	let commandKind: BroadcastCommand["kind"] | null = null;
	let commandError: unknown | null = null;
	let snapshot = emptySnapshot();
	let unsubscribeRejectedCaptureOwner = () => {};

	const commandGate = createBroadcastCommandGate();
	const presentedDisconnectTimeouts = new WeakSet<DisconnectTimeout>();
	let serializedTail: Promise<void> = Promise.resolve();

	const presentFailure = (
		failure: ReturnType<typeof toBroadcastCommandError>,
	) => {
		if (failure instanceof DisconnectTimeout) {
			if (presentedDisconnectTimeouts.has(failure)) return;
			presentedDisconnectTimeouts.add(failure);
		}

		reportError?.(failure.message);
	};

	const serialize = <A>(operation: () => Promise<A>): Promise<A> => {
		const result = serializedTail.then(operation);
		serializedTail = result.then(
			() => undefined,
			() => undefined,
		);

		return result;
	};

	const getActiveActivation = () =>
		lifecycle.tag === "active" || lifecycle.tag === "stopping"
			? lifecycle.activation
			: null;

	const getActiveBroadcastId = () => getActiveActivation()?.broadcastId ?? null;

	const emit = () => {
		snapshot = {
			activeBroadcastId: getActiveBroadcastId(),
			optimisticCaptures: snapshot.optimisticCaptures,
			rejectedCaptures: sessionId ? rejectedCaptureOwner.read(sessionId) : [],
			commandResult: {
				waiting: commandKind !== null,
				kind: commandKind,
				error: commandError,
			},
		};

		if (!disposed) onSnapshot?.(snapshot);
	};

	const subscribeRejectedCaptures = () => {
		unsubscribeRejectedCaptureOwner();
		unsubscribeRejectedCaptureOwner = rejectedCaptureOwner.subscribe(
			(changedSessionId) => {
				if (!disposed && changedSessionId === sessionId) emit();
			},
		);
	};

	subscribeRejectedCaptures();

	const updateHeartbeat = () => {
		const activeBroadcastId = getActiveBroadcastId();

		const shouldHeartbeat =
			!departing && lifecycle.tag === "active" && activeBroadcastId !== null;

		if (!shouldHeartbeat && heartbeatTimer !== null) {
			timers.clearInterval(heartbeatTimer);
			heartbeatTimer = null;
		}

		if (shouldHeartbeat && heartbeatTimer === null) {
			heartbeatFailureReported = false;

			const sendHeartbeat = () => {
				const currentBroadcastId =
					lifecycle.tag === "active" ? lifecycle.activation.broadcastId : null;

				const currentAdapters = recordingAdapters;

				if (!currentBroadcastId || !currentAdapters) return;
				void currentAdapters.heartbeat(currentBroadcastId).catch((error) => {
					const failure = toBroadcastCommandError(error);

					if (heartbeatFailureReported) return;
					heartbeatFailureReported = true;
					reportError?.(failure.message);
				});
			};

			heartbeatTimer = timers.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
			sendHeartbeat();
		}
	};

	const update = (input: {
		sessionId: Id<"sessions"> | undefined;
		recoverableBroadcastId: Id<"broadcasts"> | null | undefined;
		adapters: BroadcastCoordinatorAdapters;
		onError?: (message: string) => void;
	}) => {
		if (departing) return;
		sessionId = input.sessionId;
		recoverableBroadcastId = input.recoverableBroadcastId;
		adapters = input.adapters;

		if ("onError" in input) reportError = input.onError;

		updateHeartbeat();
		emit();
	};

	const setOptimisticCapture = (
		capture: CapturedCommit,
		activation: BroadcastActivation,
	) => {
		if (
			snapshot.optimisticCaptures.some(
				(item) => item.commitId === capture.commitId,
			)
		) {
			return;
		}

		const optimisticEntry: OperatorCommitProjection = {
			commitId: capture.commitId,
			broadcastId: activation.broadcastId,
			broadcastSequence: activation.sequence,
			commitOrdinal: capture.commitOrdinal,
			sourceText: capture.sourceText,
			sourceLanguage: capture.sourceLanguage,
			translations: {},
			status: "pending",
		};

		if (capture.speakerId !== undefined) {
			optimisticEntry.speakerId = capture.speakerId;
		}

		if (capture.entities !== undefined) {
			optimisticEntry.entities = [...capture.entities];
		}

		snapshot = {
			...snapshot,
			optimisticCaptures: [...snapshot.optimisticCaptures, optimisticEntry],
		};
		emit();
	};

	const clearOptimisticCapture = (commitId: string) => {
		const optimisticCaptures = snapshot.optimisticCaptures.filter(
			(capture) => capture.commitId !== commitId,
		);

		if (optimisticCaptures.length === snapshot.optimisticCaptures.length)
			return;
		snapshot = { ...snapshot, optimisticCaptures };
		emit();
	};

	const markRejected = (
		captures: readonly CapturedCommit[],
		reason: string,
	) => {
		if (!sessionId || captures.length === 0) return false;

		return rejectedCaptureOwner.reject(sessionId, captures, reason);
	};

	const clearRejectedCapture = (commitId: string) => {
		if (!sessionId) return;
		rejectedCaptureOwner.remove(sessionId, commitId);
	};

	const clearRejectedCaptures = () => {
		if (!sessionId) return;
		rejectedCaptureOwner.discardAll(sessionId);
	};

	const appendCaptureEvent = (event: CaptureEvent) => {
		if (event.generation > captureBuffer.generation) {
			captureBuffer = {
				...captureBuffer,
				generation: event.generation,
			};
		}

		const appended = appendCapture(captureBuffer, event);
		captureBuffer = appended.buffer;

		return appended.capture;
	};

	const drainCaptures = async (): Promise<void> => {
		while (lifecycle.tag !== "abandoning" && captureBuffer.pending.length > 0) {
			const capture = captureBuffer.pending[0];
			const activation = getActiveActivation();
			const activeSessionId = sessionId;
			const currentAdapters = recordingAdapters;

			if (!capture || !activation || !activeSessionId || !currentAdapters) {
				return;
			}

			setOptimisticCapture(capture, activation);

			try {
				const commitArgs: BroadcastCommitInput = {
					sessionId: activeSessionId,
					broadcastId: activation.broadcastId,
					commitOrdinal: capture.commitOrdinal,
					commitId: capture.commitId,
					sourceText: capture.sourceText,
					sourceLanguage: capture.sourceLanguage,
				};

				if (capture.speakerId !== undefined) {
					commitArgs.speakerId = capture.speakerId;
				}

				if (capture.entities !== undefined && capture.entities.length > 0) {
					commitArgs.entities = [...capture.entities];
				}

				await currentAdapters.acceptCommit(commitArgs);
				lastAcceptedOrdinal = Math.max(
					lastAcceptedOrdinal,
					capture.commitOrdinal,
				);
				captureBuffer = removeCapture(captureBuffer, capture.commitId);
				clearRejectedCapture(capture.commitId);
			} catch (error) {
				clearOptimisticCapture(capture.commitId);
				captureBuffer = rebaseCaptures(
					removeCapture(captureBuffer, capture.commitId),
					lastAcceptedOrdinal,
				);

				const retained = markRejected(
					[capture],
					`Could not accept caption: ${toBroadcastCommandError(error).message}`,
				);

				if (retained) {
					reportError?.(
						"A caption could not be accepted. It remains available for export.",
					);
				}
			}
		}
	};

	const rejectPendingCaptures = (reason: string) => {
		if (captureBuffer.pending.length > 0) {
			markRejected(captureBuffer.pending, reason);
		}

		captureBuffer = {
			...captureBuffer,
			broadcastId: null,
			pending: [],
		};
		emit();
	};

	const clearActiveBroadcast = (
		lastCommitOrdinal?: number,
		pendingCaptureReason?: string,
	) => {
		lifecycle =
			lastCommitOrdinal === undefined ? { tag: "idle" } : { tag: "sealed" };

		if (lastCommitOrdinal !== undefined) {
			lastAcceptedOrdinal = lastCommitOrdinal;
		}

		if (pendingCaptureReason && captureBuffer.pending.length > 0) {
			markRejected(captureBuffer.pending, pendingCaptureReason);
			captureBuffer = { ...captureBuffer, pending: [] };
		}

		captureBuffer = {
			...captureBuffer,
			generation: captureBuffer.generation + 1,
			broadcastId: null,
		};
		pendingSpeakersUpdate = null;
		updateHeartbeat();
		emit();
	};

	const getAdapters = () => {
		if (!adapters) {
			throw new BroadcastCommandError({ message: "Broadcast is not ready" });
		}

		return adapters;
	};

	const runAdapter = async <A>(operation: () => Promise<A>): Promise<A> => {
		try {
			return await operation();
		} catch (error) {
			throw toBroadcastCommandError(error);
		}
	};

	const disconnectOnce = (
		currentAdapters = recordingAdapters ?? getAdapters(),
	) => {
		disconnectResult ??= Promise.allSettled([
			currentAdapters.disconnect(),
		]).then(([result]) => result);

		return disconnectResult;
	};

	const startBroadcast = async (
		activeSessionId: Id<"sessions"> | undefined,
		recoverableId: Id<"broadcasts"> | null | undefined,
		currentAdapters: BroadcastCoordinatorAdapters,
	): Promise<BroadcastCommandResult> => {
		if (departing)
			throw new BroadcastCommandError({
				message: "Broadcast scope is closing",
			});

		if (!activeSessionId) {
			throw new BroadcastCommandError({ message: "Session is not loaded" });
		}

		const reusableGeneration =
			lifecycle.tag === "active" &&
			lifecycle.activation.broadcastId === recoverableId &&
			!realtimeFailed
				? captureBuffer.generation
				: null;

		recordingAdapters = currentAdapters;
		disconnectResult = null;
		lifecycle = { tag: "starting" };
		emit();
		realtimeFailed = false;

		const generation =
			reusableGeneration ?? (await runAdapter(() => currentAdapters.connect()));

		if (generation === false) {
			throw new BroadcastCommandError({
				message: "Realtime transcription could not connect",
			});
		}

		captureBuffer = { ...captureBuffer, generation };

		if (departing)
			throw new BroadcastCommandError({
				message: "Broadcast scope is closing",
			});

		if (realtimeFailed) {
			throw new BroadcastCommandError({
				message: "Realtime transcription failed during activation",
			});
		}

		const activation = recoverableId
			? await runAdapter(() => currentAdapters.resume(recoverableId))
			: await runAdapter(() => currentAdapters.start(activeSessionId));

		lifecycle = { tag: "active", activation };
		lastAcceptedOrdinal = activation.lastCommitOrdinal;
		captureBuffer = activateCaptureBuffer(
			captureBuffer,
			activation.broadcastId,
			activation.lastCommitOrdinal,
		);
		updateHeartbeat();
		emit();

		let activationFailed = realtimeFailed;

		if (!activationFailed) {
			await drainCaptures();

			if (
				pendingSpeakersUpdate &&
				pendingSpeakersUpdate.generation === captureBuffer.generation &&
				currentAdapters.syncSpeakers
			) {
				const update = pendingSpeakersUpdate;
				pendingSpeakersUpdate = null;
				void currentAdapters
					.syncSpeakers({
						broadcastId: activation.broadcastId,
						aliases: update.aliases,
						names: update.names,
					})
					.catch(() => {});
			}

			activationFailed = realtimeFailed;
		}

		if (activationFailed) {
			await stopBroadcast(activation.broadcastId);
			throw new BroadcastCommandError({
				message: "Realtime transcription failed during activation",
			});
		}

		if (departing) {
			await stopBroadcast(activation.broadcastId);
		}

		return { kind: "start" as const, broadcastId: activation.broadcastId };
	};

	const stopBroadcast = async (
		broadcastId: Id<"broadcasts">,
	): Promise<BroadcastCommandResult> => {
		const activeActivation = getActiveActivation();

		if (!activeActivation || activeActivation.broadcastId !== broadcastId) {
			throw new BroadcastCommandError({ message: "Broadcast is not active" });
		}

		const activeBroadcastId = activeActivation.broadcastId;
		const currentAdapters = recordingAdapters ?? getAdapters();
		lifecycle = { tag: "stopping", activation: activeActivation };
		updateHeartbeat();
		emit();
		const cleanup = await disconnectOnce(currentAdapters);

		if (cleanup.status === "rejected")
			throw toBroadcastCommandError(cleanup.reason);
		await drainCaptures();

		const stopped = await runAdapter(() =>
			currentAdapters.stop({ broadcastId: activeBroadcastId }),
		);

		clearActiveBroadcast(
			stopped.lastCommitOrdinal,
			"Broadcast stopped before acceptance",
		);

		return { kind: "stop" as const, broadcastId: activeBroadcastId };
	};

	const abandonBroadcast = async (
		broadcastId: Id<"broadcasts">,
		currentAdapters: BroadcastCoordinatorAdapters,
	): Promise<BroadcastCommandResult> => {
		lifecycle = { tag: "abandoning" };
		updateHeartbeat();

		try {
			const [server, cleanup] = await Promise.allSettled([
				runAdapter(() => currentAdapters.abandon({ broadcastId })),
				disconnectOnce(currentAdapters),
			]);

			if (cleanup.status === "rejected") throw cleanup.reason;

			if (cleanup.value.status === "rejected") {
				const failure = toBroadcastCommandError(cleanup.value.reason);

				if (!(failure instanceof DisconnectTimeout)) throw failure;
				presentFailure(failure);
			}

			if (server.status === "rejected") throw server.reason;
		} finally {
			rejectPendingCaptures("Broadcast tail was explicitly abandoned");
			clearActiveBroadcast();
		}

		return { kind: "abandon", broadcastId };
	};

	const run = async (
		command: BroadcastCommand,
	): Promise<BroadcastCommandResult> => {
		try {
			return await commandGate.run(async () => {
				if (departing)
					throw new BroadcastCommandError({
						message: "Broadcast scope is closing",
					});
				const commandAdapters = getAdapters();
				const commandSessionId = sessionId;
				const commandRecoverableId = recoverableBroadcastId;
				const previousActivation = getActiveActivation();

				if (
					command.kind === "start" &&
					lifecycle.tag === "active" &&
					lifecycle.activation.broadcastId !== commandRecoverableId
				) {
					throw new BroadcastCommandError({
						message: "Broadcast is already active",
					});
				}

				if (command.kind === "stop") {
					const activation = getActiveActivation();

					if (!activation || activation.broadcastId !== command.broadcastId) {
						throw new BroadcastCommandError({
							message: "The active Broadcast has changed",
						});
					}

					lifecycle = { tag: "stopping", activation };
					disconnectOnce();
				} else if (command.kind === "abandon") {
					if (recoverableBroadcastId !== command.broadcastId) {
						throw new BroadcastCommandError({
							message: "The Lost Broadcast has changed",
						});
					}

					lifecycle = { tag: "abandoning" };
					disconnectOnce();
				}

				updateHeartbeat();
				commandKind = command.kind;
				commandError = null;
				emit();

				try {
					return await serialize(() => {
						switch (command.kind) {
							case "start":
								return startBroadcast(
									commandSessionId,
									commandRecoverableId,
									commandAdapters,
								);
							case "stop":
								return stopBroadcast(command.broadcastId);
							case "abandon":
								return abandonBroadcast(command.broadcastId, commandAdapters);
						}
					});
				} catch (error) {
					if (command.kind === "start") {
						const cleanup = await disconnectOnce();
						const activation = getActiveActivation() ?? previousActivation;

						if (
							activation &&
							(lifecycle.tag === "starting" || lifecycle.tag === "active") &&
							cleanup.status === "fulfilled"
						) {
							lifecycle = { tag: "active", activation };
							await stopBroadcast(activation.broadcastId).catch((cause) => {
								presentFailure(toBroadcastCommandError(cause));
							});
						}

						clearActiveBroadcast();
						const failure = toBroadcastCommandError(error);
						rejectPendingCaptures(
							`Broadcast activation failed: ${failure.message}`,
						);

						if (
							cleanup.status === "rejected" &&
							!(cleanup.reason instanceof DisconnectTimeout)
						) {
							throw toBroadcastCommandError(cleanup.reason);
						}

						throw failure;
					}

					throw error;
				} finally {
					commandKind = null;
					emit();
				}
			});
		} catch (error) {
			const failure = toBroadcastCommandError(error);
			commandError = failure;
			emit();
			presentFailure(failure);
			throw failure;
		}
	};

	const handleRealtimeError = (message: string) => {
		realtimeFailed = true;

		if (departing) return;

		if (commandGate.isBusy()) return;
		reportError?.(message);

		const broadcastId = getActiveBroadcastId();

		if (!broadcastId) return;
		void run({ kind: "stop", broadcastId }).catch(
			ignorePresentedBroadcastError,
		);
	};

	const handlePagehide = () => {
		if (departing) return;
		departing = true;
		updateHeartbeat();

		if (!adapters) return;

		const cleanupAlreadyOwned =
			disconnectResult !== null || commandGate.isBusy();

		const cleanup = disconnectOnce();
		void serialize(async () => {
			if (lifecycle.tag === "active") {
				await stopBroadcast(lifecycle.activation.broadcastId);
			} else {
				const result = await cleanup;

				if (!cleanupAlreadyOwned && result.status === "rejected")
					throw toBroadcastCommandError(result.reason);
			}

			rejectPendingCaptures("Broadcast scope was left before acceptance");
		}).catch((cause) => {
			rejectPendingCaptures("Broadcast scope was left before acceptance");
			presentFailure(toBroadcastCommandError(cause));
		});
	};

	const offerCapture = (event: CaptureEvent) => {
		const capture = appendCaptureEvent(event);

		if (capture && (disposed || lifecycle.tag === "abandoning")) {
			markRejected([capture], "Broadcast scope closed before acceptance");
		}

		if (capture && !departing && getActiveBroadcastId()) {
			void serialize(drainCaptures);
		}
	};

	const offerCommitMetadata = (event: BroadcastCommitMetadataEvent) => {
		if (event.generation !== captureBuffer.generation) return;

		const updated = attachCaptureMetadata(captureBuffer, event.commitId, {
			speakerId: event.speakerId,
			entities: event.entities,
		});

		captureBuffer = updated.buffer;

		let optimisticChanged = false;

		const nextOptimistic = snapshot.optimisticCaptures.map((capture) => {
			if (capture.commitId !== event.commitId) return capture;
			optimisticChanged = true;

			const nextCapture: OperatorCommitProjection = { ...capture };

			if (event.speakerId !== undefined) {
				nextCapture.speakerId = event.speakerId;
			}

			if (event.entities !== undefined) {
				nextCapture.entities = [...event.entities];
			}

			return nextCapture;
		});

		if (optimisticChanged) {
			snapshot = { ...snapshot, optimisticCaptures: nextOptimistic };
			emit();
		}

		if (updated.matched) return;

		const activeSessionId = sessionId;
		const currentAdapters = recordingAdapters;

		if (
			!activeSessionId ||
			!currentAdapters?.attachCommitMetadata ||
			disposed ||
			lifecycle.tag === "abandoning"
		) {
			return;
		}

		const attachMetadata = currentAdapters.attachCommitMetadata;

		void serialize(async () => {
			const payload: AttachCommitMetadataArgs = {
				sessionId: activeSessionId,
				commitId: event.commitId,
			};

			if (event.speakerId !== undefined) {
				payload.speakerId = event.speakerId;
			}

			if (event.entities !== undefined && event.entities.length > 0) {
				payload.entities = [...event.entities];
			}

			await attachMetadata(payload).catch(() => {});
		});
	};

	const offerSpeakersUpdate = (event: BroadcastSpeakersUpdateEvent) => {
		if (event.generation !== captureBuffer.generation) return;

		const activation = getActiveActivation();
		const currentAdapters = recordingAdapters;

		if (
			!activation ||
			!currentAdapters?.syncSpeakers ||
			disposed ||
			lifecycle.tag === "abandoning"
		) {
			pendingSpeakersUpdate = event;

			return;
		}

		const syncSpeakers = currentAdapters.syncSpeakers;
		pendingSpeakersUpdate = null;

		void syncSpeakers({
			broadcastId: activation.broadcastId,
			aliases: event.aliases,
			names: event.names,
		}).catch(() => {});
	};

	const dispose = () => {
		if (disposed) return;
		disposed = true;
		markRejected(
			captureBuffer.pending,
			"Broadcast scope was unmounted before acceptance",
		);
		unsubscribeRejectedCaptureOwner();
		handlePagehide();
		emit();
	};

	return {
		update,
		run,
		offerCapture,
		offerCommitMetadata,
		offerSpeakersUpdate,
		handleRealtimeError,
		handlePagehide,
		dispose,
		clearRejectedCaptures,
		snapshot: () => snapshot,
	};
}
