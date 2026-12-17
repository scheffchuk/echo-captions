import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Id } from "@/convex/_generated/dataModel";
import {
	type BroadcastCommands,
	useBroadcastAdapters,
} from "@/hooks/broadcast-adapters";
import type { CapturedEntity, CaptureEvent } from "@/hooks/broadcast-capture";
import type {
	BroadcastCommitMetadataEvent,
	BroadcastSpeakersUpdateEvent,
} from "@/hooks/broadcast-coordinator";
import {
	DisconnectTimeout,
	RealtimeTranscriptionError,
} from "@/hooks/broadcast-model";
import { classifyMicrophoneError } from "@/hooks/microphone-devices";
import type { ScribeV3Handle } from "@/hooks/use-scribe-v3";
import {
	SCRIBE_V3_LIVE_MODEL_ID,
	type ScribeConnectOptions,
	type ScribeRealtimeListeners,
	type ScribeWord,
} from "@/lib/scribe-realtime";
import { fromScribeCode } from "@/shared/languages";
import {
	applySpeakerMerge,
	type BroadcastSpeakerState,
	type DiarizedSpeakerTurn,
	dominantSpeakerFromWords,
	formatSpeakerLabel,
	latestSpeakerFromWords,
	partitionEntitiesByTurns,
	type SpeakerAliases,
	type SpeakerNamesMap,
	splitDiarizedWordsIntoTurns,
} from "@/shared/speakers";
import {
	DEFAULT_SPEECH_CONFIG,
	type PartialSessionSpeechConfig,
	resolveSessionSpeechConfig,
} from "@/shared/speechConfig";

const DISCONNECT_TIMEOUT_MS = 2_000;

const CONNECTION_READY_TIMEOUT_MS = 5_000;

const KEEPALIVE_INTERVAL_MS = 5_000;

const DIARIZATION_WAIT_TIMEOUT_MS = 1_500;

const MAX_RECENT_COMMITS_FOR_CORRELATION = 64;

const EMPTY_SPEAKER_STATE: BroadcastSpeakerState = {
	aliases: {},
	names: {},
};

type ConnectionReadyWaiter = {
	generation: number;
	resolve: () => void;
	reject: (error: Error) => void;
	timeoutId: number;
};

type PendingTransformCommit = {
	commitId: string;
	segmentIndex: number;
	rawText: string;
	sourceLanguage: string;
	capturedAt: number;
	speakerId?: string;
	entities?: CapturedEntity[];
};

type PendingDiarizationSegment = {
	segmentIndex: number;
	rawText?: string;
	sourceLanguage?: string;
	capturedAt?: number;
	committedReady: boolean;
	diarizedReady: boolean;
	diarizedWords?: readonly ScribeWord[];
	entities?: CapturedEntity[];
	timeoutId?: number;
};

type EmittedCommitTurn = {
	commitId: string;
	turn: DiarizedSpeakerTurn;
};

type RecentCommitRecord = {
	rawText: string;
	turns: readonly EmittedCommitTurn[];
};

export type RealtimeScribe = Pick<
	ScribeV3Handle,
	| "status"
	| "partialTranscript"
	| "isConnected"
	| "connect"
	| "disconnect"
	| "clearTranscripts"
	| "getConnection"
> & {
	updateKeyterms?: ScribeV3Handle["updateKeyterms"];
};

export type RealtimeScribeHandlers = ScribeRealtimeListeners & {
	onConnect: () => void;
	onDisconnect: () => void;
	onClosing: () => void;
};

export type RealtimeCaptureSink = {
	onCommit?: (event: CaptureEvent) => void;
	onCommitMetadata?: (event: BroadcastCommitMetadataEvent) => void;
	onSpeakersUpdate?: (event: BroadcastSpeakersUpdateEvent) => void;
	onError?: (message: string) => void;
	onWarning?: (message: string) => void;
};

export type RealtimeConnectConfig = {
	speechConfig?: PartialSessionSpeechConfig | null;
	keyterms?: readonly string[];
	keytermLibrary?: readonly string[];
	previousText?: string;
};

function buildRealtimeConnectOverrides(
	token: string,
	deviceId: string,
	config: RealtimeConnectConfig | undefined,
): ScribeConnectOptions {
	const resolved = resolveSessionSpeechConfig(config?.speechConfig);
	const isTurnPrediction = resolved.commitStrategy === "turn_prediction";

	const overrides: ScribeConnectOptions = {
		token,
		modelId: SCRIBE_V3_LIVE_MODEL_ID,
		audioFormat: "pcm_16000",
		commitStrategy: resolved.commitStrategy,
		vadSilenceThresholdSecs: isTurnPrediction ? 1.5 : 0.35,
		includeTimestamps: !resolved.filterBackgroundAudio,
		includeLanguageDetection: true,
		multilangMode: resolved.multilangMode,
		diarize: resolved.diarize,
		inferSpeakerNames: resolved.inferSpeakerNames,
		filterBackgroundAudio: resolved.filterBackgroundAudio,
		noVerbatim: resolved.noVerbatim,
		keepaliveIntervalMs: KEEPALIVE_INTERVAL_MS,
		microphone: {
			echoCancellation: true,
			noiseSuppression: true,
			autoGainControl: true,
			deviceId,
		},
	};

	if (!resolved.filterBackgroundAudio) {
		overrides.vadThreshold = 0.3;
	}

	if (config?.keyterms && config.keyterms.length > 0) {
		overrides.keyterms = config.keyterms;
	}

	if (config?.keytermLibrary && config.keytermLibrary.length > 0) {
		overrides.keytermLibrary = config.keytermLibrary;
	}

	if (config?.previousText?.trim()) {
		overrides.previousText = config.previousText;
	}

	if (resolved.transcriptEdit.length > 0) {
		overrides.transcriptEdit = resolved.transcriptEdit;
	} else {
		if (resolved.entityDetection !== "off") {
			overrides.entityDetection = resolved.entityDetection;
		}

		if (resolved.entityRedaction !== "off") {
			overrides.entityRedaction = resolved.entityRedaction;
			overrides.entityRedactionMode = resolved.entityRedactionMode;
		}
	}

	return overrides;
}

export function useRealtimeConnection({
	sessionId,
	deviceId,
	onCommit,
	onCommitMetadata,
	onSpeakersUpdate,
	onError,
	onWarning,
	connectConfig,
	getScribeToken,
	scribe,
	registerHandlers,
}: {
	sessionId: Id<"sessions"> | undefined;
	deviceId: string;
	onCommit?: (event: CaptureEvent) => void;
	onCommitMetadata?: (event: BroadcastCommitMetadataEvent) => void;
	onSpeakersUpdate?: (event: BroadcastSpeakersUpdateEvent) => void;
	onError?: (message: string) => void;
	onWarning?: (message: string) => void;
	connectConfig?: RealtimeConnectConfig;
	getScribeToken: (args: Record<string, never>) => Promise<{ token: string }>;
	scribe: RealtimeScribe;
	registerHandlers: (handlers: RealtimeScribeHandlers) => () => void;
}) {
	const [partialSpeakerId, setPartialSpeakerId] = useState<string | undefined>(
		undefined,
	);

	const [turnProbability, setTurnProbability] = useState<number | null>(null);

	const [liveSpeakerState, setLiveSpeakerState] =
		useState<BroadcastSpeakerState>(EMPTY_SPEAKER_STATE);

	const sessionIdRef = useRef(sessionId);
	const onCommitRef = useRef(onCommit);
	const onCommitMetadataRef = useRef(onCommitMetadata);
	const onSpeakersUpdateRef = useRef(onSpeakersUpdate);
	const onErrorRef = useRef(onError);
	const onWarningRef = useRef(onWarning);
	const connectConfigRef = useRef(connectConfig);
	const generationRef = useRef(0);
	const activeGenerationRef = useRef<number | null>(null);
	const closingGenerationRef = useRef<number | null>(null);
	const mountedRef = useRef(true);
	const failedGenerationRef = useRef<number | null>(null);
	const connectionReadyWaiterRef = useRef<ConnectionReadyWaiter | null>(null);
	const lastSentKeytermsRef = useRef<string | null>(null);

	const unsubscribeHandlersRef = useRef<(() => void) | null>(null);

	const releaseHandlers = useCallback(() => {
		unsubscribeHandlersRef.current?.();
		unsubscribeHandlersRef.current = null;
	}, []);

	const disconnectPromiseRef = useRef<Promise<void> | null>(null);

	const disconnectWaiterRef = useRef<{
		resolve: () => void;
		reject: (error: DisconnectTimeout) => void;
		generation: number;
		timeoutId: number;
	} | null>(null);

	useEffect(() => {
		sessionIdRef.current = sessionId;
		onCommitRef.current = onCommit;
		onCommitMetadataRef.current = onCommitMetadata;
		onSpeakersUpdateRef.current = onSpeakersUpdate;
		onErrorRef.current = onError;
		onWarningRef.current = onWarning;
		connectConfigRef.current = connectConfig;
	});

	const createHandlers = (
		generation: number,
		sink: RealtimeCaptureSink,
		activeSpeechConfig: ReturnType<typeof resolveSessionSpeechConfig>,
	): RealtimeScribeHandlers => {
		const expectsTimestamps = !activeSpeechConfig.filterBackgroundAudio;
		const awaitsRedaction = activeSpeechConfig.entityRedaction !== "off";

		const awaitsEdit =
			!awaitsRedaction && activeSpeechConfig.transcriptEdit.length > 0;

		const awaitsDiarization =
			activeSpeechConfig.diarize && !awaitsRedaction && !awaitsEdit;

		let nextSegmentIndex = 0;
		const pendingSegmentIndices: number[] = [];
		const segmentIndexToCommitId = new Map<number, string>();
		const pendingTransforms: PendingTransformCommit[] = [];
		const pendingDiarization = new Map<number, PendingDiarizationSegment>();
		const ignoredEmptySegments = new Set<number>();
		const recentCommits: RecentCommitRecord[] = [];
		let lastPartialLanguageCode: string | undefined;
		let speakerAliases: SpeakerAliases = {};
		let speakerNames: SpeakerNamesMap = {};

		const clearDiarizationTimeout = (entry: PendingDiarizationSegment) => {
			if (entry.timeoutId !== undefined) {
				window.clearTimeout(entry.timeoutId);
				entry.timeoutId = undefined;
			}
		};

		const clearAllDiarizationTimeouts = () => {
			for (const entry of pendingDiarization.values()) {
				clearDiarizationTimeout(entry);
			}
		};

		const recordRecentCommit = (
			rawText: string,
			turns: readonly EmittedCommitTurn[],
		) => {
			recentCommits.push({ rawText, turns });

			if (recentCommits.length > MAX_RECENT_COMMITS_FOR_CORRELATION) {
				recentCommits.shift();
			}
		};

		const emitResolvedCommit = (params: {
			commitId: string;
			sourceText: string;
			sourceLanguage: string;
			capturedAt: number;
			speakerId?: string;
			entities?: CapturedEntity[];
		}) => {
			const trimmed = params.sourceText.trim();

			if (!trimmed) return;

			const event: CaptureEvent = {
				generation,
				commitId: params.commitId,
				sourceText: trimmed,
				sourceLanguage: params.sourceLanguage,
				capturedAt: params.capturedAt,
			};

			if (params.speakerId !== undefined) {
				event.speakerId = params.speakerId;
			}

			if (params.entities && params.entities.length > 0) {
				event.entities = params.entities;
			}

			sink.onCommit?.(event);
		};

		const emitDiarizedEntry = (
			entry: PendingDiarizationSegment,
			allowUndiarizedFallback: boolean,
		) => {
			if (!entry.committedReady || entry.rawText === undefined) return;

			clearDiarizationTimeout(entry);

			const rawText = entry.rawText;
			const sourceLanguage = entry.sourceLanguage ?? "";
			const capturedAt = entry.capturedAt ?? Date.now();

			if (entry.diarizedReady) {
				const turns = splitDiarizedWordsIntoTurns(
					entry.diarizedWords,
					rawText,
					speakerAliases,
				);

				if (turns.length === 0) return;

				const entityBuckets = partitionEntitiesByTurns(entry.entities, turns);
				const emittedTurns: EmittedCommitTurn[] = [];

				for (let index = 0; index < turns.length; index += 1) {
					const turn = turns[index];

					if (!turn) continue;

					const commitId = crypto.randomUUID();
					emittedTurns.push({ commitId, turn });

					emitResolvedCommit({
						commitId,
						sourceText: turn.text,
						sourceLanguage,
						capturedAt,
						speakerId: turn.speakerId,
						entities: entityBuckets[index],
					});
				}

				if (emittedTurns.length > 0) {
					recordRecentCommit(rawText, emittedTurns);
				}

				return;
			}

			if (!allowUndiarizedFallback) return;

			const trimmed = rawText.trim();

			if (!trimmed) return;

			const leadingTrim = rawText.length - rawText.trimStart().length;
			const commitId = crypto.randomUUID();
			segmentIndexToCommitId.set(entry.segmentIndex, commitId);

			const fallbackTurn: DiarizedSpeakerTurn = {
				text: trimmed,
				startChar: leadingTrim,
				endChar: leadingTrim + trimmed.length,
			};

			const [turnEntities] = partitionEntitiesByTurns(entry.entities, [
				fallbackTurn,
			]);

			recordRecentCommit(rawText, [{ commitId, turn: fallbackTurn }]);

			emitResolvedCommit({
				commitId,
				sourceText: trimmed,
				sourceLanguage,
				capturedAt,
				entities: turnEntities,
			});
		};

		const flushReadyDiarizedSegments = (forceAllCommitted: boolean) => {
			const sortedIndices = Array.from(pendingDiarization.keys()).sort(
				(left, right) => left - right,
			);

			for (const index of sortedIndices) {
				const entry = pendingDiarization.get(index);

				if (!entry) continue;

				if (forceAllCommitted) {
					clearDiarizationTimeout(entry);
					pendingDiarization.delete(index);

					if (entry.committedReady) {
						emitDiarizedEntry(entry, true);
					}

					continue;
				}

				if (entry.committedReady && entry.diarizedReady) {
					pendingDiarization.delete(index);
					emitDiarizedEntry(entry, false);
					continue;
				}

				break;
			}
		};

		const flushDiarizedSegmentsThrough = (targetSegmentIndex: number) => {
			const sortedIndices = Array.from(pendingDiarization.keys()).sort(
				(left, right) => left - right,
			);

			for (const index of sortedIndices) {
				if (index > targetSegmentIndex) break;

				const entry = pendingDiarization.get(index);

				if (!entry) continue;

				clearDiarizationTimeout(entry);
				pendingDiarization.delete(index);

				if (entry.committedReady) {
					emitDiarizedEntry(entry, true);
				}
			}

			flushReadyDiarizedSegments(false);
		};

		const handleCommittedSegment = (
			rawText: string,
			detectedLanguageCode: string | null | undefined,
			explicitSegmentIndex: number | undefined,
		) => {
			if (generation !== activeGenerationRef.current) return;

			const segmentIndex =
				explicitSegmentIndex ??
				pendingSegmentIndices.shift() ??
				nextSegmentIndex++;

			if (segmentIndex >= nextSegmentIndex) {
				nextSegmentIndex = segmentIndex + 1;
			}

			setPartialSpeakerId(undefined);
			setTurnProbability(null);

			const trimmed = rawText.trim();

			const sourceLanguage =
				fromScribeCode(detectedLanguageCode ?? lastPartialLanguageCode) ?? "";

			lastPartialLanguageCode = undefined;

			if (!trimmed) {
				if (awaitsDiarization) {
					const existing = pendingDiarization.get(segmentIndex);

					if (existing) {
						clearDiarizationTimeout(existing);
						pendingDiarization.delete(segmentIndex);
					}

					ignoredEmptySegments.add(segmentIndex);
					flushReadyDiarizedSegments(false);
				}

				return;
			}

			const capturedAt = Date.now();
			const leadingTrim = rawText.length - rawText.trimStart().length;

			if (awaitsRedaction || awaitsEdit) {
				const commitId = crypto.randomUUID();
				segmentIndexToCommitId.set(segmentIndex, commitId);

				recordRecentCommit(rawText, [
					{
						commitId,
						turn: {
							text: trimmed,
							startChar: leadingTrim,
							endChar: leadingTrim + trimmed.length,
						},
					},
				]);

				pendingTransforms.push({
					commitId,
					segmentIndex,
					rawText,
					sourceLanguage,
					capturedAt,
				});

				return;
			}

			if (awaitsDiarization) {
				const existing = pendingDiarization.get(segmentIndex);

				const entry: PendingDiarizationSegment = existing ?? {
					segmentIndex,
					committedReady: false,
					diarizedReady: false,
				};

				entry.rawText = rawText;
				entry.sourceLanguage = sourceLanguage;
				entry.capturedAt = capturedAt;
				entry.committedReady = true;
				pendingDiarization.set(segmentIndex, entry);

				if (entry.diarizedReady) {
					flushReadyDiarizedSegments(false);

					return;
				}

				clearDiarizationTimeout(entry);

				entry.timeoutId = window.setTimeout(() => {
					if (
						generation !== activeGenerationRef.current &&
						generation !== closingGenerationRef.current
					) {
						return;
					}

					flushDiarizedSegmentsThrough(segmentIndex);
				}, DIARIZATION_WAIT_TIMEOUT_MS);

				return;
			}

			const commitId = crypto.randomUUID();
			segmentIndexToCommitId.set(segmentIndex, commitId);

			recordRecentCommit(rawText, [
				{
					commitId,
					turn: {
						text: trimmed,
						startChar: leadingTrim,
						endChar: leadingTrim + trimmed.length,
					},
				},
			]);

			emitResolvedCommit({
				commitId,
				sourceText: trimmed,
				sourceLanguage,
				capturedAt,
			});
		};

		const resolvePendingTransform = (
			originalText: string,
			transformedText: string,
		) => {
			if (generation !== activeGenerationRef.current) return;

			const matchIndex = pendingTransforms.findIndex(
				(item) => item.rawText === originalText,
			);

			const index = matchIndex >= 0 ? matchIndex : 0;
			const pending = pendingTransforms[index];

			if (!pending) return;
			pendingTransforms.splice(index, 1);

			emitResolvedCommit({
				commitId: pending.commitId,
				sourceText: transformedText,
				sourceLanguage: pending.sourceLanguage,
				capturedAt: pending.capturedAt,
				speakerId: pending.speakerId,
				entities: pending.entities,
			});
		};

		const reportRealtimeFailure = (message: string) => {
			if (
				generation !== activeGenerationRef.current ||
				failedGenerationRef.current === generation
			)
				return;
			failedGenerationRef.current = generation;
			const failure = new RealtimeTranscriptionError({ message });
			const waiter = connectionReadyWaiterRef.current;

			if (waiter?.generation === generation) {
				connectionReadyWaiterRef.current = null;
				window.clearTimeout(waiter.timeoutId);
				waiter.reject(failure);

				return;
			}

			sink.onError?.(failure.message);
		};

		const signalReady = () => {
			const waiter = connectionReadyWaiterRef.current;

			if (
				!waiter ||
				waiter.generation !== generation ||
				generation !== activeGenerationRef.current
			) {
				return;
			}

			connectionReadyWaiterRef.current = null;
			window.clearTimeout(waiter.timeoutId);
			waiter.resolve();
		};

		const handleDisconnect = () => {
			if (
				activeGenerationRef.current !== generation &&
				closingGenerationRef.current !== generation
			)
				return;

			// Flush any pending diarized commits so stopping or disconnecting never loses speech.
			if (pendingDiarization.size > 0) {
				flushReadyDiarizedSegments(true);
			}

			clearAllDiarizationTimeouts();

			// Never flush unredacted text if entity redaction was requested.
			if (awaitsEdit && pendingTransforms.length > 0) {
				for (const pending of pendingTransforms.splice(0)) {
					emitResolvedCommit({
						commitId: pending.commitId,
						sourceText: pending.rawText,
						sourceLanguage: pending.sourceLanguage,
						capturedAt: pending.capturedAt,
						speakerId: pending.speakerId,
						entities: pending.entities,
					});
				}
			}

			const expectedClose = closingGenerationRef.current === generation;

			if (!expectedClose) {
				reportRealtimeFailure(
					"Realtime transcription disconnected unexpectedly. Start recording again.",
				);
			}

			releaseHandlers();
			activeGenerationRef.current = null;
			closingGenerationRef.current = null;
			lastSentKeytermsRef.current = null;

			if (mountedRef.current) {
				setPartialSpeakerId(undefined);
				setTurnProbability(null);
			}

			const readyWaiter = connectionReadyWaiterRef.current;

			if (readyWaiter) {
				connectionReadyWaiterRef.current = null;
				window.clearTimeout(readyWaiter.timeoutId);
				readyWaiter.reject(
					new RealtimeTranscriptionError({
						message: "Realtime transcription disconnected during activation",
					}),
				);
			}

			const waiter = disconnectWaiterRef.current;

			if (!waiter) return;
			disconnectWaiterRef.current = null;
			window.clearTimeout(waiter.timeoutId);
			waiter.resolve();
		};

		return {
			onClosing: () => {
				if (activeGenerationRef.current === generation)
					closingGenerationRef.current = generation;
			},
			onOpen: signalReady,
			onConnect: signalReady,
			onSessionStarted: signalReady,
			onClose: handleDisconnect,
			onDisconnect: handleDisconnect,
			onPartialTranscript: (data) => {
				if (generation !== activeGenerationRef.current) return;

				if (data.language_code) {
					lastPartialLanguageCode = data.language_code;
				}

				if (mountedRef.current) {
					setTurnProbability(
						data.turn_probability === undefined ? null : data.turn_probability,
					);

					if (data.words && data.words.length > 0) {
						const speaker = latestSpeakerFromWords(data.words, speakerAliases);
						setPartialSpeakerId(speaker);
					} else if (!data.text.trim()) {
						setPartialSpeakerId(undefined);
					}
				}
			},
			onCommittedTranscript: (data) => {
				if (generation !== activeGenerationRef.current) return;

				if (expectsTimestamps) {
					const index = data.segment_index ?? nextSegmentIndex++;

					if (index >= nextSegmentIndex) {
						nextSegmentIndex = index + 1;
					}

					pendingSegmentIndices.push(index);

					return;
				}

				handleCommittedSegment(data.text, undefined, data.segment_index);
			},
			onCommittedTranscriptWithTimestamps: (data) => {
				handleCommittedSegment(
					data.text,
					data.language_code,
					data.segment_index,
				);
			},
			onDiarizedTranscript: (data) => {
				if (generation !== activeGenerationRef.current) return;

				if (awaitsDiarization) {
					if (ignoredEmptySegments.has(data.segment_index)) {
						ignoredEmptySegments.delete(data.segment_index);

						return;
					}

					const fallbackCommitId = segmentIndexToCommitId.get(
						data.segment_index,
					);

					if (fallbackCommitId && !pendingDiarization.has(data.segment_index)) {
						const speakerId = dominantSpeakerFromWords(
							data.words,
							speakerAliases,
						);

						if (speakerId) {
							sink.onCommitMetadata?.({
								generation,
								commitId: fallbackCommitId,
								speakerId,
							});
						}

						return;
					}

					const existing = pendingDiarization.get(data.segment_index);

					const entry: PendingDiarizationSegment = existing ?? {
						segmentIndex: data.segment_index,
						committedReady: false,
						diarizedReady: false,
					};

					entry.diarizedReady = true;
					entry.diarizedWords = data.words;
					clearDiarizationTimeout(entry);
					pendingDiarization.set(data.segment_index, entry);
					flushReadyDiarizedSegments(false);

					return;
				}

				const commitId = segmentIndexToCommitId.get(data.segment_index);

				if (!commitId) return;

				const speakerId = dominantSpeakerFromWords(data.words, speakerAliases);

				if (!speakerId) return;

				const pending = pendingTransforms.find(
					(item) => item.commitId === commitId,
				);

				if (pending) {
					pending.speakerId = speakerId;

					return;
				}

				sink.onCommitMetadata?.({
					generation,
					commitId,
					speakerId,
				});
			},
			onSpeakersMerged: (data) => {
				if (generation !== activeGenerationRef.current) return;

				speakerAliases = applySpeakerMerge(
					speakerAliases,
					data.from_speaker_id,
					data.to_speaker_id,
				);

				if (mountedRef.current) {
					setLiveSpeakerState({
						aliases: { ...speakerAliases },
						names: { ...speakerNames },
					});
				}

				sink.onSpeakersUpdate?.({
					generation,
					aliases: { ...speakerAliases },
					names: { ...speakerNames },
				});
			},
			onSpeakerNames: (data) => {
				if (generation !== activeGenerationRef.current) return;
				speakerNames = { ...data.speaker_names };

				if (mountedRef.current) {
					setLiveSpeakerState({
						aliases: { ...speakerAliases },
						names: { ...speakerNames },
					});
				}

				sink.onSpeakersUpdate?.({
					generation,
					aliases: { ...speakerAliases },
					names: { ...speakerNames },
				});
			},
			onCommittedTranscriptEntities: (data) => {
				if (generation !== activeGenerationRef.current) return;

				if (data.entities.length === 0) return;

				const mappedEntities: CapturedEntity[] = data.entities.map(
					(entity) => ({
						text: entity.text,
						entityType: entity.entity_type,
						startChar: entity.start_char,
						endChar: entity.end_char,
					}),
				);

				const pending = pendingTransforms.find(
					(item) => item.rawText === data.text,
				);

				if (pending) {
					pending.entities = mappedEntities;

					return;
				}

				for (const pendingSegment of pendingDiarization.values()) {
					if (
						pendingSegment.rawText === data.text &&
						pendingSegment.entities === undefined
					) {
						pendingSegment.entities = mappedEntities;

						return;
					}
				}

				for (let index = recentCommits.length - 1; index >= 0; index -= 1) {
					const candidate = recentCommits[index];

					if (candidate && candidate.rawText === data.text) {
						const turns = candidate.turns.map((entry) => entry.turn);
						const buckets = partitionEntitiesByTurns(mappedEntities, turns);

						for (
							let turnIndex = 0;
							turnIndex < candidate.turns.length;
							turnIndex += 1
						) {
							const emitted = candidate.turns[turnIndex];
							const turnEntities = buckets[turnIndex];

							if (emitted && turnEntities && turnEntities.length > 0) {
								sink.onCommitMetadata?.({
									generation,
									commitId: emitted.commitId,
									entities: turnEntities,
								});
							}
						}

						return;
					}
				}
			},
			onRedactedTranscript: (data) => {
				if (!awaitsRedaction) return;
				resolvePendingTransform(data.text, data.redacted_text);
			},
			onEditedTranscript: (data) => {
				if (!awaitsEdit) return;
				resolvePendingTransform(data.text, data.edited_text);
			},
			onKeytermsUpdated: () => {},
			onKeytermsUpdateRejected: (data) => {
				if (generation !== activeGenerationRef.current) return;
				sink.onWarning?.(
					data.detail || "Some glossary keyterms could not be applied live.",
				);
			},
			onWarning: (data) => {
				if (generation !== activeGenerationRef.current) return;

				if (data.warning) {
					sink.onWarning?.(data.warning);
				}
			},
			onError: (error) => {
				try {
					const classified = classifyMicrophoneError(error);
					reportRealtimeFailure(classified.message);
				} catch {
					reportRealtimeFailure(
						"Realtime transcription failed. Stop and start recording again.",
					);
				}
			},
			onAuthError: () =>
				reportRealtimeFailure("Realtime transcription authorization failed."),
			onQuotaExceededError: () =>
				reportRealtimeFailure("Realtime transcription quota was exceeded."),
			onCommitThrottledError: () =>
				reportRealtimeFailure("Realtime transcription is temporarily busy."),
			onTranscriberError: () =>
				reportRealtimeFailure(
					"Realtime transcription failed. Stop and start recording again.",
				),
			onUnacceptedTermsError: () =>
				reportRealtimeFailure(
					"Realtime transcription terms were not accepted.",
				),
			onRateLimitedError: () =>
				reportRealtimeFailure("Realtime transcription is rate limited."),
			onInputError: () =>
				reportRealtimeFailure(
					"Realtime transcription rejected the audio input.",
				),
			onInvalidRequestError: (data) =>
				reportRealtimeFailure(
					data.error
						? `Realtime transcription rejected settings: ${data.error}`
						: "Realtime transcription rejected the session settings.",
				),
			onQueueOverflowError: () =>
				reportRealtimeFailure("Realtime transcription audio queue overflowed."),
			onResourceExhaustedError: () =>
				reportRealtimeFailure(
					"Realtime transcription resources are temporarily exhausted.",
				),
			onSessionTimeLimitExceededError: () =>
				reportRealtimeFailure(
					"Realtime transcription reached its session limit.",
				),
			onChunkSizeExceededError: () =>
				reportRealtimeFailure(
					"Realtime transcription rejected an audio frame.",
				),
			onInsufficientAudioActivityError: () =>
				reportRealtimeFailure(
					"Realtime transcription stopped because no speech was detected.",
				),
		};
	};

	const scribeRef = useRef(scribe);
	const createHandlersRef = useRef(createHandlers);
	const registerHandlersRef = useRef(registerHandlers);

	useEffect(() => {
		scribeRef.current = scribe;
		createHandlersRef.current = createHandlers;
		registerHandlersRef.current = registerHandlers;
	});

	const disconnect = useCallback((): Promise<void> => {
		if (disconnectPromiseRef.current) return disconnectPromiseRef.current;
		const currentScribe = scribeRef.current;

		if (!currentScribe.getConnection()) {
			releaseHandlers();
			activeGenerationRef.current = null;
			lastSentKeytermsRef.current = null;

			return Promise.resolve();
		}

		const generation = activeGenerationRef.current;

		if (generation === null) {
			closingGenerationRef.current = generationRef.current;
			currentScribe.disconnect();
			currentScribe.clearTranscripts();

			return Promise.resolve();
		}

		const promise = new Promise<void>((resolve, reject) => {
			const timeoutId = window.setTimeout(() => {
				const waiter = disconnectWaiterRef.current;

				if (!waiter || waiter.generation !== generation) return;
				disconnectWaiterRef.current = null;
				// Keep the native close barrier: its own CLOSE listener mutates the
				// hook's connection reference. Reuse is safe only after that event.

				if (activeGenerationRef.current === generation) {
					activeGenerationRef.current = null;
				}

				reject(
					new DisconnectTimeout({
						message:
							"Timed out waiting for the transcription connection to close",
					}),
				);
			}, DISCONNECT_TIMEOUT_MS);

			disconnectWaiterRef.current = {
				resolve,
				reject,
				generation,
				timeoutId,
			};
		});

		disconnectPromiseRef.current = promise;
		closingGenerationRef.current = generation;
		currentScribe.disconnect();
		currentScribe.clearTranscripts();

		return promise;
	}, [releaseHandlers]);

	const connect = useCallback(
		async (sink?: RealtimeCaptureSink) => {
			const currentScribe = scribeRef.current;

			const captureSink: RealtimeCaptureSink = sink ?? {
				onCommit: onCommitRef.current,
				onCommitMetadata: onCommitMetadataRef.current,
				onSpeakersUpdate: onSpeakersUpdateRef.current,
				onError: onErrorRef.current,
				onWarning: onWarningRef.current,
			};

			if (!deviceId || !sessionIdRef.current) return false;

			if (
				!mountedRef.current ||
				closingGenerationRef.current !== null ||
				activeGenerationRef.current !== null ||
				currentScribe.getConnection()
			) {
				return false;
			}

			disconnectPromiseRef.current = null;
			const generation = generationRef.current + 1;
			generationRef.current = generation;
			activeGenerationRef.current = generation;
			failedGenerationRef.current = null;

			if (mountedRef.current) {
				setPartialSpeakerId(undefined);
				setTurnProbability(null);
				setLiveSpeakerState(EMPTY_SPEAKER_STATE);
			}

			const readiness = new Promise<void>((resolve, reject) => {
				const timeoutId = window.setTimeout(() => {
					const waiter = connectionReadyWaiterRef.current;

					if (!waiter || waiter.generation !== generation) return;
					connectionReadyWaiterRef.current = null;
					reject(
						new RealtimeTranscriptionError({
							message:
								"Timed out waiting for realtime transcription to connect",
						}),
					);
				}, CONNECTION_READY_TIMEOUT_MS);

				connectionReadyWaiterRef.current = {
					generation,
					resolve,
					reject,
					timeoutId,
				};
			});

			try {
				const { token } = await getScribeToken({});

				if (!mountedRef.current || activeGenerationRef.current !== generation) {
					const waiter = connectionReadyWaiterRef.current;

					if (waiter?.generation === generation) {
						connectionReadyWaiterRef.current = null;
						window.clearTimeout(waiter.timeoutId);
						waiter.resolve();
					}

					return false;
				}

				const currentConfig = connectConfigRef.current;

				const resolvedSpeechConfig = resolveSessionSpeechConfig(
					currentConfig?.speechConfig,
				);

				try {
					currentScribe.clearTranscripts();

					const overrides = buildRealtimeConnectOverrides(
						token,
						deviceId,
						currentConfig,
					);

					lastSentKeytermsRef.current = JSON.stringify(
						overrides.keyterms ?? [],
					);

					const connected = currentScribe.connect(overrides);

					unsubscribeHandlersRef.current = registerHandlersRef.current(
						createHandlersRef.current(
							generation,
							captureSink,
							resolvedSpeechConfig,
						),
					);
					await connected;
				} catch (cause) {
					const microphoneError = classifyMicrophoneError(cause);
					throw new RealtimeTranscriptionError({
						message: microphoneError.message,
					});
				}

				if (!mountedRef.current || activeGenerationRef.current !== generation) {
					const waiter = connectionReadyWaiterRef.current;

					if (waiter?.generation === generation) {
						connectionReadyWaiterRef.current = null;
						window.clearTimeout(waiter.timeoutId);
						waiter.resolve();
					}

					if (activeGenerationRef.current === generation) {
						activeGenerationRef.current = null;
					}

					closingGenerationRef.current = generation;
					currentScribe.getConnection()?.close();

					return false;
				}

				await readiness;

				return generation;
			} catch (error) {
				const waiter = connectionReadyWaiterRef.current;

				if (waiter?.generation === generation) {
					connectionReadyWaiterRef.current = null;
					window.clearTimeout(waiter.timeoutId);
					waiter.resolve();
				}

				try {
					await disconnect();
				} catch (cleanup) {
					if (!(cleanup instanceof DisconnectTimeout)) throw cleanup;
				}

				throw error;
			}
		},
		[deviceId, getScribeToken, disconnect],
	);

	// Sync keyterm changes mid-session via Scribe v3 Live's `update_keyterms` message.
	const keytermsKey = useMemo(
		() => JSON.stringify(connectConfig?.keyterms ?? []),
		[connectConfig?.keyterms],
	);

	useEffect(() => {
		if (!scribe.isConnected) return;

		if (lastSentKeytermsRef.current === keytermsKey) return;

		const updated = scribeRef.current.updateKeyterms?.(
			connectConfigRef.current?.keyterms ?? [],
		);

		if (updated) {
			lastSentKeytermsRef.current = keytermsKey;
		}
	}, [scribe.isConnected, keytermsKey]);

	useEffect(() => {
		mountedRef.current = true;

		return () => {
			mountedRef.current = false;
			const waiter = connectionReadyWaiterRef.current;

			if (waiter) {
				connectionReadyWaiterRef.current = null;
				window.clearTimeout(waiter.timeoutId);
				waiter.resolve();
			}

			void disconnect().catch((cause) => {
				if (!(cause instanceof DisconnectTimeout)) throw cause;

				if (!mountedRef.current) {
					releaseHandlers();
					closingGenerationRef.current = null;
				}
			});
		};
	}, [disconnect, releaseHandlers]);

	const partialSpeakerLabel = useMemo(
		() =>
			formatSpeakerLabel(
				partialSpeakerId,
				liveSpeakerState.aliases,
				liveSpeakerState.names,
			),
		[partialSpeakerId, liveSpeakerState],
	);

	return {
		status: scribe.status,
		partialTranscript: scribe.partialTranscript,
		partialSpeakerLabel,
		turnProbability,
		liveSpeakerState,
		isConnected: scribe.isConnected,
		connect,
		disconnect,
	};
}

export function useLiveRealtimeConnection({
	sessionId,
	deviceId,
	onCommit,
	onCommitMetadata,
	onSpeakersUpdate,
	onError,
	onWarning,
	connectConfig,
	getScribeToken,
}: {
	sessionId: Id<"sessions"> | undefined;
	deviceId: string;
	onCommit?: (event: CaptureEvent) => void;
	onCommitMetadata?: (event: BroadcastCommitMetadataEvent) => void;
	onSpeakersUpdate?: (event: BroadcastSpeakersUpdateEvent) => void;
	onError?: (message: string) => void;
	onWarning?: (message: string) => void;
	connectConfig?: RealtimeConnectConfig;
	getScribeToken: BroadcastCommands["getScribeToken"];
}) {
	const { useScribe } = useBroadcastAdapters();

	const scribe = useScribe({
		modelId: SCRIBE_V3_LIVE_MODEL_ID,
		commitStrategy: DEFAULT_SPEECH_CONFIG.commitStrategy,
		vadSilenceThresholdSecs: 1.5,
		vadThreshold: 0.3,
		includeTimestamps: true,
		includeLanguageDetection: true,
		audioFormat: "pcm_16000",
		microphone: {
			echoCancellation: true,
			noiseSuppression: true,
			autoGainControl: true,
		},
	});

	return useRealtimeConnection({
		sessionId,
		deviceId,
		onCommit,
		onCommitMetadata,
		onSpeakersUpdate,
		onError,
		onWarning,
		connectConfig,
		getScribeToken,
		scribe,
		registerHandlers: scribe.registerHandlers,
	});
}
