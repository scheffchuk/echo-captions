import http, { type IncomingMessage, type ServerResponse } from "node:http";
import {
	convexToJson,
	type JSONValue,
	jsonToConvex,
	type Value,
} from "convex/values";
import { Predicate } from "effect";
import { type RawData, WebSocket, WebSocketServer } from "ws";
import type { TranslationMapping } from "../../shared/translationMappings";
import {
	MockConvexBackendError,
	MockConvexState,
	type TranslationMode,
} from "./mock-convex-state";

type JsonObject = { [key: string]: JSONValue };

type ConvexObject = { [key: string]: Value | undefined };

type QuerySubscription = {
	queryId: number;
	udfPath: string;
	args: ConvexObject;
	lastSignature: string | null;
};

type ClientConnection = {
	ws: WebSocket;
	querySetVersion: number;
	identityVersion: number;
	ts: number;
	userId: string | null;
	authToken: string | null;
	queries: Map<number, QuerySubscription>;
};

type TransitionModification =
	| {
			type: "QueryUpdated";
			queryId: number;
			value: JSONValue;
			logLines: string[];
			journal: null;
	  }
	| {
			type: "QueryFailed";
			queryId: number;
			errorMessage: string;
			errorData?: JSONValue;
			logLines: string[];
			journal: null;
	  }
	| {
			type: "QueryRemoved";
			queryId: number;
	  };

function encodeTs(ts: number): string {
	const buffer = Buffer.alloc(8);
	buffer.writeBigUInt64LE(BigInt(ts), 0);

	return buffer.toString("base64");
}

function decodeTs(encoded: string): number {
	const buffer = Buffer.from(encoded, "base64");

	if (buffer.length < 8) return 0;

	return Number(buffer.readBigUInt64LE(0));
}

function isJsonObject(value: JSONValue | undefined): value is JsonObject {
	return Predicate.isObject(value) && !Array.isArray(value);
}

function isConvexObject(value: Value): value is ConvexObject {
	return (
		Predicate.isObject(value) &&
		!Array.isArray(value) &&
		!(value instanceof ArrayBuffer)
	);
}

function toConvexArgs(rawArgs: JSONValue | undefined): ConvexObject {
	if (!Array.isArray(rawArgs) || rawArgs.length === 0) return {};

	const first = rawArgs[0];

	if (first === undefined) return {};

	const converted = jsonToConvex(first);

	return isConvexObject(converted) ? converted : {};
}

type FormattedError = {
	message: string;
	data?: Value;
};

type EvaluatedQuery = {
	modification: TransitionModification;
	signature: string;
};

type WsErrorResponse = {
	type: "MutationResponse" | "ActionResponse";
	requestId: number;
	success: false;
	result: string;
	errorData?: JSONValue;
	logLines: string[];
};

type HttpErrorResponse = {
	status: "error";
	errorMessage: string;
	errorData?: JSONValue;
	logLines: string[];
};

function formatErrorPayload(
	error: Error | MockConvexBackendError,
): FormattedError {
	if (error instanceof MockConvexBackendError) {
		return {
			message: error.message,
			data: error.data,
		};
	}

	return { message: error.message };
}

function toErrorInstance(
	caught: Error | string | number | boolean | null,
): Error {
	if (caught instanceof Error) return caught;

	return new Error(String(caught));
}

function readBearerToken(req: IncomingMessage): string | null {
	const header = req.headers.authorization;

	if (!Predicate.isString(header)) return null;

	const match = /^Bearer\s+(.+)$/i.exec(header.trim());

	return match?.[1] ?? null;
}

function parseJsonObject(raw: string): JsonObject {
	// SAFETY: JSON.parse output conforms to JSONValue for valid JSON payloads.
	const parsed = JSON.parse(raw) as JSONValue;

	return isJsonObject(parsed) ? parsed : {};
}

function readJsonBody(req: IncomingMessage): Promise<JsonObject> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];

		req.on("data", (chunk: Buffer) => {
			chunks.push(chunk);
		});

		req.on("end", () => {
			const raw = Buffer.concat(chunks).toString("utf8").trim();

			if (!raw) {
				resolve({});

				return;
			}

			try {
				resolve(parseJsonObject(raw));
			} catch (error) {
				reject(error);
			}
		});

		req.on("error", reject);
	});
}

function writeJson(
	res: ServerResponse,
	statusCode: number,
	payload: JsonObject,
) {
	const body = JSON.stringify(payload);

	res.writeHead(statusCode, {
		"Content-Type": "application/json",
		"Access-Control-Allow-Origin": "*",
		"Access-Control-Allow-Headers":
			"Content-Type, Authorization, Convex-Client",
		"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
	});
	res.end(body);
}

function rawDataToString(raw: RawData): string {
	if (Predicate.isString(raw)) return raw;

	if (Buffer.isBuffer(raw)) return raw.toString("utf8");

	if (Array.isArray(raw)) return Buffer.concat(raw).toString("utf8");

	return Buffer.from(raw).toString("utf8");
}

export type MockConvexServerHandle = {
	port: number;
	url: string;
	state: MockConvexState;
	close: () => Promise<void>;
};

export async function startMockConvexServer(
	port = 0,
	host = "127.0.0.1",
): Promise<MockConvexServerHandle> {
	const state = new MockConvexState();
	const clients = new Set<ClientConnection>();
	let globalTs = 1;

	const nextTs = () => {
		globalTs += 1;

		return globalTs;
	};

	const sendJson = (client: ClientConnection, payload: JsonObject) => {
		if (client.ws.readyState === WebSocket.OPEN) {
			client.ws.send(JSON.stringify(payload));
		}
	};

	const evaluateQuery = (
		client: ClientConnection,
		sub: QuerySubscription,
	): EvaluatedQuery => {
		try {
			const value = state.runQuery(sub.udfPath, sub.args, client.userId);
			const encoded = convexToJson(value);
			const signature = `ok:${JSON.stringify(encoded)}`;

			return {
				signature,
				modification: {
					type: "QueryUpdated",
					queryId: sub.queryId,
					value: encoded,
					logLines: [],
					journal: null,
				},
			};
		} catch (caught) {
			const formatted = formatErrorPayload(
				// SAFETY: caught runtime errors in query execution are Error instances.
				toErrorInstance(caught as Error),
			);

			const errorData =
				formatted.data !== undefined ? convexToJson(formatted.data) : undefined;

			const signature = `err:${formatted.message}:${JSON.stringify(errorData)}`;

			const modification: TransitionModification = {
				type: "QueryFailed",
				queryId: sub.queryId,
				errorMessage: formatted.message,
				logLines: [],
				journal: null,
			};

			if (errorData !== undefined) {
				modification.errorData = errorData;
			}

			return { signature, modification };
		}
	};

	const sendTransition = (
		client: ClientConnection,
		startVersion: { querySet: number; ts: number; identity: number },
		endVersion: { querySet: number; ts: number; identity: number },
		modifications: TransitionModification[],
	) => {
		client.querySetVersion = endVersion.querySet;
		client.identityVersion = endVersion.identity;
		client.ts = endVersion.ts;

		sendJson(client, {
			type: "Transition",
			startVersion: {
				querySet: startVersion.querySet,
				ts: encodeTs(startVersion.ts),
				identity: startVersion.identity,
			},
			endVersion: {
				querySet: endVersion.querySet,
				ts: encodeTs(endVersion.ts),
				identity: endVersion.identity,
			},
			modifications,
		});
	};

	const broadcastAllQueries = (
		targetTs: number,
		forceClient?: ClientConnection,
	) => {
		for (const client of clients) {
			if (client.ws.readyState !== WebSocket.OPEN) continue;

			const modifications: TransitionModification[] = [];

			for (const sub of client.queries.values()) {
				const evaluated = evaluateQuery(client, sub);

				if (evaluated.signature !== sub.lastSignature) {
					sub.lastSignature = evaluated.signature;
					modifications.push(evaluated.modification);
				}
			}

			if (modifications.length === 0 && client !== forceClient) continue;

			sendTransition(
				client,
				{
					querySet: client.querySetVersion,
					ts: client.ts,
					identity: client.identityVersion,
				},
				{
					querySet: client.querySetVersion,
					ts: Math.max(targetTs, client.ts + 1),
					identity: client.identityVersion,
				},
				modifications,
			);
		}
	};

	const handleClientMessage = (
		client: ClientConnection,
		message: JsonObject,
	) => {
		const msgType = message.type;

		if (!Predicate.isString(msgType)) return;

		switch (msgType) {
			case "Connect": {
				client.querySetVersion = 0;
				client.identityVersion = 0;
				client.ts = 0;
				client.queries.clear();

				if (Predicate.isString(message.maxObservedTimestamp)) {
					const observed = decodeTs(message.maxObservedTimestamp);

					if (observed >= globalTs) {
						globalTs = observed + 1;
					}
				}

				break;
			}

			case "Authenticate": {
				const tokenType = message.tokenType;

				const baseVersion = Predicate.isNumber(message.baseVersion)
					? message.baseVersion
					: client.identityVersion;

				if (tokenType === "User" && Predicate.isString(message.value)) {
					const resolvedUserId = state.resolveUserIdFromToken(message.value);

					if (!resolvedUserId) {
						sendJson(client, {
							type: "AuthError",
							error: "Invalid authentication token",
							baseVersion,
							authUpdateAttempted: true,
						});

						return;
					}

					client.userId = resolvedUserId;
					client.authToken = message.value;
				} else {
					client.userId = null;
					client.authToken = null;
				}

				const startVersion = {
					querySet: client.querySetVersion,
					ts: client.ts,
					identity: baseVersion,
				};

				const endIdentity = baseVersion + 1;
				const modifications: TransitionModification[] = [];

				for (const sub of client.queries.values()) {
					const evaluated = evaluateQuery(client, sub);
					sub.lastSignature = evaluated.signature;
					modifications.push(evaluated.modification);
				}

				sendTransition(
					client,
					startVersion,
					{
						querySet: client.querySetVersion,
						ts: nextTs(),
						identity: endIdentity,
					},
					modifications,
				);

				break;
			}

			case "ModifyQuerySet": {
				const baseVersion = Predicate.isNumber(message.baseVersion)
					? message.baseVersion
					: client.querySetVersion;

				const newVersion = Predicate.isNumber(message.newVersion)
					? message.newVersion
					: baseVersion + 1;

				const rawMods = Array.isArray(message.modifications)
					? message.modifications
					: [];

				const modifications: TransitionModification[] = [];

				for (const rawMod of rawMods) {
					if (!isJsonObject(rawMod) || !Predicate.isString(rawMod.type))
						continue;

					if (
						rawMod.type === "Add" &&
						Predicate.isNumber(rawMod.queryId) &&
						Predicate.isString(rawMod.udfPath)
					) {
						const sub: QuerySubscription = {
							queryId: rawMod.queryId,
							udfPath: rawMod.udfPath,
							args: toConvexArgs(rawMod.args),
							lastSignature: null,
						};

						client.queries.set(sub.queryId, sub);
						const evaluated = evaluateQuery(client, sub);
						sub.lastSignature = evaluated.signature;
						modifications.push(evaluated.modification);
					} else if (
						rawMod.type === "Remove" &&
						Predicate.isNumber(rawMod.queryId)
					) {
						client.queries.delete(rawMod.queryId);
						modifications.push({
							type: "QueryRemoved",
							queryId: rawMod.queryId,
						});
					}
				}

				sendTransition(
					client,
					{
						querySet: baseVersion,
						ts: client.ts,
						identity: client.identityVersion,
					},
					{
						querySet: newVersion,
						ts: nextTs(),
						identity: client.identityVersion,
					},
					modifications,
				);

				break;
			}

			case "Mutation": {
				const requestId = Predicate.isNumber(message.requestId)
					? message.requestId
					: 0;

				const udfPath = Predicate.isString(message.udfPath)
					? message.udfPath
					: "";

				const args = toConvexArgs(message.args);

				try {
					const result = state.runMutation(udfPath, args, client.userId);
					const mutationTs = nextTs();

					sendJson(client, {
						type: "MutationResponse",
						requestId,
						success: true,
						result: convexToJson(result),
						ts: encodeTs(mutationTs),
						logLines: [],
					});

					broadcastAllQueries(mutationTs, client);
				} catch (caught) {
					const formatted = formatErrorPayload(
						// SAFETY: caught runtime errors in mutation execution are Error instances.
						toErrorInstance(caught as Error),
					);

					const response: WsErrorResponse = {
						type: "MutationResponse",
						requestId,
						success: false,
						result: formatted.message,
						logLines: [],
					};

					if (formatted.data !== undefined) {
						response.errorData = convexToJson(formatted.data);
					}

					sendJson(client, response);
				}

				break;
			}

			case "Action": {
				const requestId = Predicate.isNumber(message.requestId)
					? message.requestId
					: 0;

				const udfPath = Predicate.isString(message.udfPath)
					? message.udfPath
					: "";

				const args = toConvexArgs(message.args);

				try {
					const result = state.runAction(
						udfPath,
						args,
						client.userId,
						client.authToken,
					);

					sendJson(client, {
						type: "ActionResponse",
						requestId,
						success: true,
						result: convexToJson(result),
						logLines: [],
					});

					broadcastAllQueries(nextTs());
				} catch (caught) {
					const formatted = formatErrorPayload(
						// SAFETY: caught runtime errors in action execution are Error instances.
						toErrorInstance(caught as Error),
					);

					const response: WsErrorResponse = {
						type: "ActionResponse",
						requestId,
						success: false,
						result: formatted.message,
						logLines: [],
					};

					if (formatted.data !== undefined) {
						response.errorData = convexToJson(formatted.data);
					}

					sendJson(client, response);
				}

				break;
			}

			case "Event": {
				break;
			}

			default: {
				break;
			}
		}
	};

	const server = http.createServer((req, res) => {
		void (async () => {
			if (req.method === "OPTIONS") {
				res.writeHead(204, {
					"Access-Control-Allow-Origin": "*",
					"Access-Control-Allow-Headers":
						"Content-Type, Authorization, Convex-Client",
					"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
				});
				res.end();

				return;
			}

			const url = new URL(req.url ?? "/", `http://${host}`);

			if (req.method === "GET" && url.pathname === "/health") {
				writeJson(res, 200, { ok: true });

				return;
			}

			if (req.method === "GET" && url.pathname === "/__e2e/inspect") {
				// SAFETY: inspect() returns plain JSON-serializable state snapshot.
				const snapshot = state.inspect() as JSONValue;
				writeJson(res, 200, { ok: true, state: snapshot });

				return;
			}

			if (req.method === "POST" && url.pathname === "/__e2e/reset") {
				const body = await readJsonBody(req);
				state.reset({ allowSignup: body.allowSignup === true });

				for (const client of clients) {
					client.userId = null;
					client.authToken = null;
				}

				broadcastAllQueries(nextTs());
				writeJson(res, 200, { ok: true });

				return;
			}

			if (
				req.method === "POST" &&
				url.pathname === "/__e2e/mark-broadcast-lost"
			) {
				const body = await readJsonBody(req);
				const slug = Predicate.isString(body.slug) ? body.slug : "";
				const result = state.markBroadcastLostBySlug(slug);
				broadcastAllQueries(nextTs());
				writeJson(res, 200, { ok: result !== null, result });

				return;
			}

			if (
				req.method === "POST" &&
				url.pathname === "/__e2e/set-translation-mode"
			) {
				const body = await readJsonBody(req);

				const mode: TranslationMode =
					body.mode === "hold" || body.mode === "fail-next"
						? body.mode
						: "instant";

				state.setTranslationMode(mode);
				writeJson(res, 200, { ok: true, mode });

				return;
			}

			if (
				req.method === "POST" &&
				url.pathname === "/__e2e/release-translations"
			) {
				const released = state.releaseHeldTranslations();
				broadcastAllQueries(nextTs());
				writeJson(res, 200, { ok: true, released });

				return;
			}

			if (
				req.method === "POST" &&
				url.pathname === "/__e2e/bump-glossary-revision"
			) {
				const body = await readJsonBody(req);
				const slug = Predicate.isString(body.slug) ? body.slug : "";
				const mappings: TranslationMapping[] = [];

				if (Array.isArray(body.translationMappings)) {
					for (const item of body.translationMappings) {
						if (
							isJsonObject(item) &&
							Predicate.isString(item.term) &&
							Predicate.isString(item.targetLanguage) &&
							Predicate.isString(item.translation)
						) {
							mappings.push({
								term: item.term,
								targetLanguage: item.targetLanguage,
								translation: item.translation,
							});
						}
					}
				}

				const result = state.bumpGlossaryRevisionBySlug(slug, mappings);
				broadcastAllQueries(nextTs());
				writeJson(res, 200, { ok: true, revisionId: result.revisionId });

				return;
			}

			if (
				req.method === "POST" &&
				(url.pathname === "/api/query" ||
					url.pathname === "/api/mutation" ||
					url.pathname === "/api/action")
			) {
				const body = await readJsonBody(req);
				const udfPath = Predicate.isString(body.path) ? body.path : "";
				const args = toConvexArgs(body.args);
				const token = readBearerToken(req);
				const userId = state.resolveUserIdFromToken(token);

				try {
					let value: Value;

					if (url.pathname === "/api/query") {
						value = state.runQuery(udfPath, args, userId);
					} else if (url.pathname === "/api/mutation") {
						value = state.runMutation(udfPath, args, userId);
						broadcastAllQueries(nextTs());
					} else {
						value = state.runAction(udfPath, args, userId, token);
						broadcastAllQueries(nextTs());
					}

					writeJson(res, 200, {
						status: "success",
						value: convexToJson(value),
						logLines: [],
					});
				} catch (caught) {
					const formatted = formatErrorPayload(
						// SAFETY: caught runtime errors in HTTP API execution are Error instances.
						toErrorInstance(caught as Error),
					);

					const response: HttpErrorResponse = {
						status: "error",
						errorMessage: formatted.message,
						logLines: [],
					};

					if (formatted.data !== undefined) {
						response.errorData = convexToJson(formatted.data);
					}

					writeJson(res, 200, response);
				}

				return;
			}

			writeJson(res, 404, { error: "Not found" });
		})().catch((caught: Error) => {
			const formatted = formatErrorPayload(caught);
			writeJson(res, 500, { error: formatted.message });
		});
	});

	const wss = new WebSocketServer({ server });

	wss.on("connection", (ws) => {
		const client: ClientConnection = {
			ws,
			querySetVersion: 0,
			identityVersion: 0,
			ts: 0,
			userId: null,
			authToken: null,
			queries: new Map(),
		};

		clients.add(client);

		ws.on("message", (raw) => {
			try {
				const parsed = parseJsonObject(rawDataToString(raw));
				handleClientMessage(client, parsed);
			} catch {
				// Ignore malformed frames in test server
			}
		});

		ws.on("close", () => {
			clients.delete(client);
		});
	});

	await new Promise<void>((resolve) => {
		server.listen(port, host, () => resolve());
	});

	const address = server.address();

	const resolvedPort =
		address &&
		Predicate.isObject(address) &&
		"port" in address &&
		Predicate.isNumber(address.port)
			? address.port
			: port;

	return {
		port: resolvedPort,
		url: `http://${host}:${resolvedPort}`,
		state,
		close: () =>
			new Promise<void>((resolve, reject) => {
				for (const client of clients) {
					client.ws.terminate();
				}

				clients.clear();

				wss.close(() => {
					server.close((error) => {
						if (error) reject(error);
						else resolve();
					});
				});
			}),
	};
}
