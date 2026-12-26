import type { Page, WebSocketRoute } from "@playwright/test";
import type { JSONValue } from "convex/values";
import { Predicate } from "effect";

type JsonObject = { [key: string]: JSONValue };

export type ScribeConnectionSnapshot = {
	url: string;
	searchParams: Record<string, string[]>;
	audioChunkCount: number;
	keytermUpdates: string[][];
	closed: boolean;
};

function isJsonObject(value: JSONValue | undefined): value is JsonObject {
	return Predicate.isObject(value) && !Array.isArray(value);
}

/**
 * Deterministic controller for Scribe v3 Live WebSockets intercepted in Chromium
 * via Playwright's native `page.routeWebSocket`. Zero production code hooks are
 * required: the real `ScribeRealtimeConnection` opens `wss://api.elevenlabs.io/...`
 * and this controller drives exact Scribe v3 Live wire events.
 */
export class MockScribeController {
	private activeRoute: WebSocketRoute | null = null;
	private connectionHistory: ScribeConnectionSnapshot[] = [];
	private segmentCounter = 0;
	private sessionCounter = 0;
	private waitForConnectionResolvers: Array<(route: WebSocketRoute) => void> =
		[];
	private keytermUpdateResolvers: Array<(keyterms: string[]) => void> = [];

	async attach(page: Page): Promise<void> {
		await page.routeWebSocket(
			/wss:\/\/api\.elevenlabs\.io\/v1\/speech-to-text\/realtime/,
			(ws) => {
				this.sessionCounter += 1;
				const parsedUrl = new URL(ws.url());
				const searchParams: Record<string, string[]> = {};

				for (const [key, value] of parsedUrl.searchParams.entries()) {
					const existing = searchParams[key];

					if (existing) {
						existing.push(value);
					} else {
						searchParams[key] = [value];
					}
				}

				const snapshot: ScribeConnectionSnapshot = {
					url: ws.url(),
					searchParams,
					audioChunkCount: 0,
					keytermUpdates: [],
					closed: false,
				};

				this.connectionHistory.push(snapshot);
				this.activeRoute = ws;

				ws.onMessage((raw) => {
					if (!Predicate.isString(raw)) return;

					try {
						// SAFETY: Scribe client messages over WebSocket are JSON objects.
						const parsed = JSON.parse(raw) as JSONValue;

						if (!isJsonObject(parsed)) return;

						if (parsed.message_type === "input_audio_chunk") {
							snapshot.audioChunkCount += 1;
						} else if (
							parsed.message_type === "update_keyterms" &&
							Array.isArray(parsed.keyterms)
						) {
							const terms: string[] = [];

							for (const item of parsed.keyterms) {
								if (Predicate.isString(item)) terms.push(item);
							}

							snapshot.keytermUpdates.push(terms);
							const waiters = this.keytermUpdateResolvers.splice(0);

							for (const resolve of waiters) {
								resolve(terms);
							}
						}
					} catch {
						// Ignore malformed client frames
					}
				});

				ws.onClose((code, reason) => {
					snapshot.closed = true;

					if (this.activeRoute === ws) {
						this.activeRoute = null;
					}

					// Echo the WebSocket close handshake so Chromium fires the client's `close` event.
					void ws.close({ code: code ?? 1000, reason: reason ?? "" });
				});

				// Emit Scribe v3 Live session_started immediately after WebSocket open.
				ws.send(
					JSON.stringify({
						message_type: "session_started",
						session_id: `e2e-scribe-session-${this.sessionCounter}`,
					}),
				);

				const waiters = this.waitForConnectionResolvers.splice(0);

				for (const resolve of waiters) {
					resolve(ws);
				}
			},
		);
	}

	get connections(): readonly ScribeConnectionSnapshot[] {
		return this.connectionHistory;
	}

	async waitForConnection(timeoutMs = 10_000): Promise<void> {
		if (this.activeRoute) return;

		await new Promise<void>((resolve, reject) => {
			const timer = setTimeout(() => {
				reject(new Error("Timed out waiting for Scribe WebSocket connection"));
			}, timeoutMs);

			this.waitForConnectionResolvers.push(() => {
				clearTimeout(timer);
				resolve();
			});
		});
	}

	async waitForKeytermUpdate(
		expectedTerm: string,
		timeoutMs = 10_000,
	): Promise<string[]> {
		const latest = this.connectionHistory.at(-1);

		const alreadyReceived = latest?.keytermUpdates.find((terms) =>
			terms.includes(expectedTerm),
		);

		if (alreadyReceived) return alreadyReceived;

		return await new Promise<string[]>((resolve, reject) => {
			const timer = setTimeout(() => {
				reject(
					new Error(
						`Timed out waiting for Scribe update_keyterms containing "${expectedTerm}"`,
					),
				);
			}, timeoutMs);

			const check = (terms: string[]) => {
				if (terms.includes(expectedTerm)) {
					clearTimeout(timer);
					resolve(terms);
				} else {
					this.keytermUpdateResolvers.push(check);
				}
			};

			this.keytermUpdateResolvers.push(check);
		});
	}

	emitPartial(text: string, languageCode = "en"): void {
		const ws = this.requireActiveSocket();

		ws.send(
			JSON.stringify({
				message_type: "partial_transcript",
				text,
				language_code: languageCode,
				turn_probability: 0.42,
			}),
		);
	}

	emitCommit(text: string, languageCode = "en"): number {
		const ws = this.requireActiveSocket();
		const segmentIndex = this.segmentCounter;
		this.segmentCounter += 1;

		// Mirror real Scribe v3 Live sequence: committed_transcript followed by
		// committed_transcript_with_timestamps (with detected language_code).
		ws.send(
			JSON.stringify({
				message_type: "committed_transcript",
				text,
				segment_index: segmentIndex,
			}),
		);

		ws.send(
			JSON.stringify({
				message_type: "committed_transcript_with_timestamps",
				text,
				language_code: languageCode,
				segment_index: segmentIndex,
			}),
		);

		return segmentIndex;
	}

	simulateUnexpectedDrop(code = 1006, reason = "Simulated network drop"): void {
		const ws = this.requireActiveSocket();
		this.activeRoute = null;
		ws.close({ code, reason });
	}

	private requireActiveSocket(): WebSocketRoute {
		if (!this.activeRoute) {
			throw new Error("No active Scribe WebSocket connection");
		}

		return this.activeRoute;
	}
}
