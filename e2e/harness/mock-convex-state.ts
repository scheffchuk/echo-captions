import crypto from "node:crypto";
import { ConvexError, type Value } from "convex/values";
import { Predicate } from "effect";
import {
	computeTranslationTargets,
	normalizeLanguageList,
	resolveSourceLanguage,
	validateAudienceLanguages,
} from "../../convex/lib/languages";
import {
	canonicalizeTranslationMappings,
	translationDocuments,
} from "../../convex/lib/translationMappings";
import { parseEmail } from "../../shared/email";
import { parseAndValidateKeytermLibrary } from "../../shared/keyterms";
import {
	resolveSessionSpeechConfig,
	type SessionSpeechConfig,
} from "../../shared/speechConfig";
import {
	canonicalTranslationMappingsEqual,
	filterMappingsForAudience,
	type TranslationMapping,
} from "../../shared/translationMappings";

export type BroadcastStatus = "active" | "lost" | "stopping" | "sealed";

export type TranslationMode = "instant" | "hold" | "fail-next";

export type DetectedEntity = {
	text: string;
	entityType: string;
	startChar: number;
	endChar: number;
};

type StoredUser = {
	_id: string;
	email: string;
	passwordHash: string;
	createdAt: number;
};

type StoredToken = {
	token: string;
	refreshToken: string;
	userId: string;
};

type StoredMappingRevision = {
	_id: string;
	sessionId: string;
	revision: number;
	mappings: TranslationMapping[];
};

type StoredKeytermLibrary = {
	sessionId: string;
	termsText: string;
	termCount: number;
};

type StoredSession = {
	_id: string;
	_creationTime: number;
	title: string;
	slug: string;
	ownerId: string;
	description?: string;
	eventDate?: number;
	audienceLanguages: string[];
	lastCommitSequence: number;
	lastBroadcastSequence: number;
	deletionRequestedAt?: number;
	translationMappingRevisionId?: string;
	speechConfig?: SessionSpeechConfig;
	lastActivityAt?: number;
};

type StoredBroadcast = {
	_id: string;
	sessionId: string;
	sequence: number;
	status: BroadcastStatus;
	startedAt: number;
	lastHeartbeatAt: number;
	lastCommitOrdinal: number;
	pendingCommitCount: number;
	finalCommitOrdinal?: number;
	sealedAt?: number;
};

type StoredBroadcastSpeakers = {
	sessionId: string;
	broadcastId: string;
	aliases: Record<string, string>;
	names: Record<string, string>;
};

type StoredAcceptedCommitTarget = {
	_id: string;
	acceptedCommitId: string;
	sessionId: string;
	targetLanguage: string;
	status: "pending" | "translated" | "failed";
	translation?: string;
	error?: string;
};

type StoredAcceptedCommit = {
	_id: string;
	sessionId: string;
	broadcastId: string;
	broadcastSequence: number;
	commitOrdinal: number;
	commitId: string;
	sequence: number;
	sourceText: string;
	sourceLanguage: string;
	speakerId?: string;
	entities?: DetectedEntity[];
	translationTargets: string[];
	translationMappingRevisionId?: string;
	targetCount: number;
	completedTargetCount: number;
	failedTargetCount: number;
	status: "pending" | "translated" | "failed";
	segmentId?: string;
	error?: string;
};

type StoredSegment = {
	_id: string;
	_creationTime: number;
	sessionId: string;
	broadcastId: string;
	broadcastSequence: number;
	commitOrdinal: number;
	commitId: string;
	sequence: number;
	sourceText: string;
	sourceLanguage: string;
	speakerId?: string;
	entities?: DetectedEntity[];
	status: "translated" | "failed";
	translations: Record<string, string>;
	acceptedCommitId: string;
	error?: string;
};

type PaginationOpts = {
	numItems: number;
	cursor: string | null;
};

type ConvexObject = { [key: string]: Value | undefined };

type ActiveBroadcastProjection = {
	_id: string;
	sequence: number;
	status: BroadcastStatus;
	startedAt: number;
	lastCommitOrdinal: number;
	finalCommitOrdinal?: number;
};

type BroadcastProjectionValue = {
	isLive: boolean;
	activeBroadcast: ActiveBroadcastProjection | null;
};

type BroadcastResultRecord = {
	broadcastId: string;
	sequence: number;
	status: BroadcastStatus;
	lastCommitOrdinal: number;
	finalCommitOrdinal?: number;
};

type SessionViewRecord = {
	_id: string;
	_creationTime: number;
	title: string;
	slug: string;
	ownerId: string;
	description?: string;
	eventDate?: number;
	audienceLanguages: string[];
	lastCommitSequence: number;
	lastBroadcastSequence: number;
	deletionRequestedAt?: number;
	translationMappingRevisionId?: string;
	speechConfig?: SessionSpeechConfig;
	lastActivityAt?: number;
	translationMappings: TranslationMapping[];
	keytermLibraryCount: number;
	isLive: boolean;
	activeBroadcast: ActiveBroadcastProjection | null;
};

type PublicSessionViewRecord = {
	_id: string;
	title: string;
	slug: string;
	description?: string;
	eventDate?: number;
	audienceLanguages: string[];
	isLive: boolean;
	activeBroadcast: ActiveBroadcastProjection | null;
};

type PublicSegmentRecord = {
	_id: string;
	_creationTime: number;
	sessionId: string;
	broadcastId: string;
	sourceText: string;
	sourceLanguage: string;
	speakerId?: string;
	status: "translated" | "failed";
	translations: Record<string, string>;
	error?: string;
};

type OperatorCommitViewRecord = {
	acceptedCommitId: string;
	commitId: string;
	sessionId: string;
	broadcastId: string;
	broadcastSequence: number;
	commitOrdinal: number;
	sequence: number;
	sourceText: string;
	sourceLanguage: string;
	speakerId?: string;
	entities?: DetectedEntity[];
	translationTargets: string[];
	status: "pending" | "translated" | "failed";
	targetCount: number;
	completedTargetCount: number;
	failedTargetCount: number;
	translations: Record<string, string>;
	segmentId: string | null;
	segmentStatus: "translated" | "failed" | null;
	error?: string;
};

type IssuedTokenPair = {
	token: string;
	refreshToken: string;
};

type RevisionIdResult = {
	revisionId: string;
};

export class MockConvexBackendError extends Error {
	readonly data: Value;

	constructor(code: string, message: string) {
		super(message);
		this.name = "MockConvexBackendError";
		this.data = { code, message };
	}
}

function isConvexObject(value: Value | undefined): value is ConvexObject {
	return (
		Predicate.isObject(value) &&
		!Array.isArray(value) &&
		!(value instanceof ArrayBuffer)
	);
}

function hashPassword(password: string): string {
	return crypto.createHash("sha256").update(password).digest("hex");
}

function createJwtToken(userId: string, sessionNonce: string): string {
	const header = Buffer.from(
		JSON.stringify({ alg: "HS256", typ: "JWT" }),
	).toString("base64url");

	const nowSeconds = Math.floor(Date.now() / 1000);

	const payload = Buffer.from(
		JSON.stringify({
			iss: "https://e2e.echo.local",
			sub: `${userId}|authSessions:${sessionNonce}`,
			iat: nowSeconds,
			exp: nowSeconds + 3600,
		}),
	).toString("base64url");

	const sig = crypto
		.createHmac("sha256", "e2e-test-signing-key")
		.update(`${header}.${payload}`)
		.digest("base64url");

	return `${header}.${payload}.${sig}`;
}

function readString(args: ConvexObject, key: string): string {
	const value = args[key];

	if (!Predicate.isString(value)) {
		throw new MockConvexBackendError(
			"invalid_argument",
			`Expected string for ${key}`,
		);
	}

	return value;
}

function readOptionalString(
	args: ConvexObject,
	key: string,
): string | undefined {
	const value = args[key];

	if (value === undefined || value === null) return undefined;

	if (!Predicate.isString(value)) {
		throw new MockConvexBackendError(
			"invalid_argument",
			`Expected string for ${key}`,
		);
	}

	return value;
}

function readNumber(args: ConvexObject, key: string): number {
	const value = args[key];

	if (!Predicate.isNumber(value)) {
		throw new MockConvexBackendError(
			"invalid_argument",
			`Expected number for ${key}`,
		);
	}

	return value;
}

function readOptionalNumber(
	args: ConvexObject,
	key: string,
): number | undefined {
	const value = args[key];

	if (value === undefined || value === null) return undefined;

	if (!Predicate.isNumber(value)) {
		throw new MockConvexBackendError(
			"invalid_argument",
			`Expected number for ${key}`,
		);
	}

	return value;
}

function readStringArray(args: ConvexObject, key: string): string[] {
	const value = args[key];

	if (!Array.isArray(value)) {
		throw new MockConvexBackendError(
			"invalid_argument",
			`Expected array for ${key}`,
		);
	}

	const items: string[] = [];

	for (const item of value) {
		if (!Predicate.isString(item)) {
			throw new MockConvexBackendError(
				"invalid_argument",
				`Expected string array element for ${key}`,
			);
		}

		items.push(item);
	}

	return items;
}

function readStringRecord(args: ConvexObject, key: string) {
	const value = args[key];

	if (!isConvexObject(value)) {
		throw new MockConvexBackendError(
			"invalid_argument",
			`Expected record for ${key}`,
		);
	}

	const out: Record<string, string> = {};

	for (const [entryKey, entryValue] of Object.entries(value)) {
		if (Predicate.isString(entryValue)) {
			out[entryKey] = entryValue;
		}
	}

	return out;
}

function readTranslationMappings(raw: Value | undefined): TranslationMapping[] {
	if (raw === undefined || raw === null) return [];

	if (!Array.isArray(raw)) {
		throw new MockConvexBackendError(
			"mapping_validation_error",
			"Translation mappings must be an array",
		);
	}

	const out: TranslationMapping[] = [];

	for (const item of raw) {
		if (!isConvexObject(item)) {
			throw new MockConvexBackendError(
				"mapping_validation_error",
				"Invalid translation mapping entry",
			);
		}

		const term = Predicate.isString(item.term) ? item.term : "";

		const targetLanguage = Predicate.isString(item.targetLanguage)
			? item.targetLanguage
			: "";

		const translation = Predicate.isString(item.translation)
			? item.translation
			: "";

		out.push({ term, targetLanguage, translation });
	}

	return out;
}

function readEntities(raw: Value | undefined): DetectedEntity[] | undefined {
	if (!Array.isArray(raw) || raw.length === 0) return undefined;

	const out: DetectedEntity[] = [];

	for (const item of raw) {
		if (!isConvexObject(item)) continue;

		if (
			Predicate.isString(item.text) &&
			Predicate.isString(item.entityType) &&
			Predicate.isNumber(item.startChar) &&
			Predicate.isNumber(item.endChar)
		) {
			out.push({
				text: item.text,
				entityType: item.entityType,
				startChar: item.startChar,
				endChar: item.endChar,
			});
		}
	}

	return out.length > 0 ? out : undefined;
}

function readPaginationOpts(args: ConvexObject): PaginationOpts {
	const raw = args.paginationOpts;

	if (!isConvexObject(raw)) {
		return { numItems: 100, cursor: null };
	}

	const numItems = Predicate.isNumber(raw.numItems) ? raw.numItems : 100;
	const cursor = Predicate.isString(raw.cursor) ? raw.cursor : null;

	return { numItems, cursor };
}

function normalizeUdfPath(udfPath: string): string {
	return udfPath.replace(/\.js:/, ":");
}

function toBroadcastResultValue(
	broadcast: StoredBroadcast,
): BroadcastResultRecord {
	const result: BroadcastResultRecord = {
		broadcastId: broadcast._id,
		sequence: broadcast.sequence,
		status: broadcast.status,
		lastCommitOrdinal: broadcast.lastCommitOrdinal,
	};

	if (broadcast.finalCommitOrdinal !== undefined) {
		result.finalCommitOrdinal = broadcast.finalCommitOrdinal;
	}

	return result;
}

function deterministicTranslate(
	sourceText: string,
	targetLanguage: string,
	mappings: readonly TranslationMapping[],
): string {
	const [document] = translationDocuments(sourceText, mappings, [
		targetLanguage,
	]);

	if (!document) {
		return `[${targetLanguage.toUpperCase()}] ${sourceText}`;
	}

	const tag = targetLanguage.toUpperCase();
	const parts: string[] = [];

	for (const span of document.spans) {
		if (span.kind === "fixed") {
			parts.push(span.replacement);
		} else {
			parts.push(span.text);
		}
	}

	return `[${tag}] ${parts.join("")}`;
}

export class MockConvexState {
	private idCounter = 0;
	private tokenCounter = 0;
	private allowSignup = false;
	private translationMode: TranslationMode = "instant";
	private heldCommitIds: string[] = [];

	private users = new Map<string, StoredUser>();
	private tokensByAccess = new Map<string, StoredToken>();
	private tokensByRefresh = new Map<string, StoredToken>();
	private sessions = new Map<string, StoredSession>();
	private reservedSlugs = new Set<string>();
	private mappingRevisions = new Map<string, StoredMappingRevision>();
	private keytermLibraries = new Map<string, StoredKeytermLibrary>();
	private broadcasts = new Map<string, StoredBroadcast>();
	private broadcastSpeakers = new Map<string, StoredBroadcastSpeakers>();
	private acceptedCommits = new Map<string, StoredAcceptedCommit>();
	private acceptedCommitTargets = new Map<string, StoredAcceptedCommitTarget>();
	private segments = new Map<string, StoredSegment>();

	reset(options?: { allowSignup?: boolean }) {
		this.idCounter = 0;
		this.tokenCounter = 0;
		this.allowSignup = options?.allowSignup === true;
		this.translationMode = "instant";
		this.heldCommitIds = [];
		this.users.clear();
		this.tokensByAccess.clear();
		this.tokensByRefresh.clear();
		this.sessions.clear();
		this.reservedSlugs.clear();
		this.mappingRevisions.clear();
		this.keytermLibraries.clear();
		this.broadcasts.clear();
		this.broadcastSpeakers.clear();
		this.acceptedCommits.clear();
		this.acceptedCommitTargets.clear();
		this.segments.clear();
	}

	setTranslationMode(mode: TranslationMode) {
		this.translationMode = mode;
	}

	private nextId(prefix: string): string {
		this.idCounter += 1;

		return `${prefix}_${String(this.idCounter).padStart(4, "0")}`;
	}

	resolveUserIdFromToken(token: string | null): string | null {
		if (!token) return null;

		return this.tokensByAccess.get(token)?.userId ?? null;
	}

	private requireOperatorId(userId: string | null): string {
		if (!userId || !this.users.has(userId)) {
			throw new MockConvexBackendError(
				"not_authenticated",
				"Not authenticated",
			);
		}

		return userId;
	}

	private getOwnedSession(sessionId: string, ownerId: string): StoredSession {
		const session = this.sessions.get(sessionId);

		if (!session || session.ownerId !== ownerId) {
			throw new MockConvexBackendError("unauthorized", "Unauthorized");
		}

		return session;
	}

	private getAvailableOwnedSession(
		sessionId: string,
		ownerId: string,
	): StoredSession {
		const session = this.getOwnedSession(sessionId, ownerId);

		if (session.deletionRequestedAt !== undefined) {
			throw new MockConvexBackendError(
				"session_deleting",
				"Session is being deleted",
			);
		}

		return session;
	}

	private getOwnedBroadcast(
		broadcastId: string,
		ownerId: string,
	): StoredBroadcast {
		const broadcast = this.broadcasts.get(broadcastId);

		if (!broadcast) {
			throw new MockConvexBackendError(
				"broadcast_not_found",
				"Broadcast not found",
			);
		}

		this.getOwnedSession(broadcast.sessionId, ownerId);

		return broadcast;
	}

	private findUnresolvedBroadcast(sessionId: string): StoredBroadcast | null {
		for (const broadcast of this.broadcasts.values()) {
			if (broadcast.sessionId === sessionId && broadcast.status !== "sealed") {
				return broadcast;
			}
		}

		return null;
	}

	private projectBroadcast(
		broadcast: StoredBroadcast | null,
		audience: "public" | "owner",
	): BroadcastProjectionValue {
		const visible =
			audience === "owner" && broadcast?.status !== "sealed"
				? broadcast
				: audience === "public" && broadcast?.status === "active"
					? broadcast
					: null;

		if (!visible) {
			return {
				isLive: false,
				activeBroadcast: null,
			};
		}

		const activeBroadcast: ActiveBroadcastProjection = {
			_id: visible._id,
			sequence: visible.sequence,
			status: visible.status,
			startedAt: visible.startedAt,
			lastCommitOrdinal: visible.lastCommitOrdinal,
		};

		if (visible.finalCommitOrdinal !== undefined) {
			activeBroadcast.finalCommitOrdinal = visible.finalCommitOrdinal;
		}

		return {
			isLive: visible.status === "active",
			activeBroadcast,
		};
	}

	private toSessionView(session: StoredSession): SessionViewRecord {
		const unresolved = this.findUnresolvedBroadcast(session._id);

		const revision = session.translationMappingRevisionId
			? this.mappingRevisions.get(session.translationMappingRevisionId)
			: undefined;

		const keytermCount = this.keytermLibraries.get(session._id)?.termCount ?? 0;

		const projection = this.projectBroadcast(unresolved, "owner");

		const view: SessionViewRecord = {
			_id: session._id,
			_creationTime: session._creationTime,
			title: session.title,
			slug: session.slug,
			ownerId: session.ownerId,
			audienceLanguages: [...session.audienceLanguages],
			lastCommitSequence: session.lastCommitSequence,
			lastBroadcastSequence: session.lastBroadcastSequence,
			translationMappings: (revision?.mappings ?? []).map((mapping) => ({
				term: mapping.term,
				targetLanguage: mapping.targetLanguage,
				translation: mapping.translation,
			})),
			keytermLibraryCount: keytermCount,
			isLive: projection.isLive,
			activeBroadcast: projection.activeBroadcast,
		};

		if (session.description !== undefined) {
			view.description = session.description;
		}

		if (session.eventDate !== undefined) {
			view.eventDate = session.eventDate;
		}

		if (session.deletionRequestedAt !== undefined) {
			view.deletionRequestedAt = session.deletionRequestedAt;
		}

		if (session.translationMappingRevisionId !== undefined) {
			view.translationMappingRevisionId = session.translationMappingRevisionId;
		}

		if (session.speechConfig !== undefined) {
			view.speechConfig = { ...session.speechConfig };
		}

		if (session.lastActivityAt !== undefined) {
			view.lastActivityAt = session.lastActivityAt;
		}

		return view;
	}

	private toPublicSessionView(session: StoredSession): PublicSessionViewRecord {
		const unresolved = this.findUnresolvedBroadcast(session._id);
		const projection = this.projectBroadcast(unresolved, "public");

		const view: PublicSessionViewRecord = {
			_id: session._id,
			title: session.title,
			slug: session.slug,
			audienceLanguages: normalizeLanguageList(session.audienceLanguages),
			isLive: projection.isLive,
			activeBroadcast: projection.activeBroadcast,
		};

		if (session.description !== undefined) {
			view.description = session.description;
		}

		if (session.eventDate !== undefined) {
			view.eventDate = session.eventDate;
		}

		return view;
	}

	private nextMappingRevision(
		sessionId: string,
		mappings: TranslationMapping[],
	): string {
		let maxRevision = 0;

		for (const rev of this.mappingRevisions.values()) {
			if (rev.sessionId === sessionId && rev.revision > maxRevision) {
				maxRevision = rev.revision;
			}
		}

		const id = this.nextId("rev");

		this.mappingRevisions.set(id, {
			_id: id,
			sessionId,
			revision: maxRevision + 1,
			mappings: mappings.map((item) => ({ ...item })),
		});

		return id;
	}

	private uniqueSlug(title: string): string {
		const base =
			title
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, "-")
				.replace(/^-+|-+$/g, "")
				.slice(0, 32) || "session";

		let candidate = base;
		let suffix = 1;

		while (this.reservedSlugs.has(candidate)) {
			suffix += 1;
			candidate = `${base}-${suffix}`;
		}

		this.reservedSlugs.add(candidate);

		return candidate;
	}

	private issueTokensForUser(userId: string): IssuedTokenPair {
		this.tokenCounter += 1;
		const nonce = String(this.tokenCounter);
		const token = createJwtToken(userId, nonce);
		const refreshToken = `e2e-refresh-${userId}-${nonce}`;
		const record: StoredToken = { token, refreshToken, userId };
		this.tokensByAccess.set(token, record);
		this.tokensByRefresh.set(refreshToken, record);

		return { token, refreshToken };
	}

	private completeAcceptedCommit(commitIdKey: string, forceFail = false) {
		const commit = this.acceptedCommits.get(commitIdKey);

		if (commit?.status !== "pending") return;

		const broadcast = this.broadcasts.get(commit.broadcastId);

		if (!broadcast) return;

		const mappings = commit.translationMappingRevisionId
			? (this.mappingRevisions.get(commit.translationMappingRevisionId)
					?.mappings ?? [])
			: [];

		const targets: StoredAcceptedCommitTarget[] = [];

		for (const target of this.acceptedCommitTargets.values()) {
			if (target.acceptedCommitId === commit._id) {
				targets.push(target);
			}
		}

		const translations: Record<string, string> = {};
		let completedCount = 0;
		let failedCount = 0;

		for (const target of targets) {
			if (target.status === "pending") {
				if (forceFail) {
					target.status = "failed";
					target.error = "Simulated translation provider error";
				} else {
					target.status = "translated";
					target.translation = deterministicTranslate(
						commit.sourceText,
						target.targetLanguage,
						mappings,
					);
					target.error = undefined;
				}
			}

			if (target.status === "translated" && target.translation) {
				completedCount += 1;
				translations[target.targetLanguage] = target.translation;
			} else if (target.status === "failed") {
				failedCount += 1;
			}
		}

		const isFailed = failedCount > 0;
		const finalStatus = isFailed ? "failed" : "translated";
		const finalTranslations = isFailed ? {} : translations;
		const finalError = isFailed ? "Translation failed" : undefined;

		const hadSegment = commit.segmentId !== undefined;

		if (commit.segmentId) {
			const existing = this.segments.get(commit.segmentId);

			if (existing) {
				existing.status = finalStatus;
				existing.translations = finalTranslations;
				existing.error = finalError;
			}
		} else {
			const segmentId = this.nextId("seg");

			const segment: StoredSegment = {
				_id: segmentId,
				_creationTime: Date.now(),
				sessionId: commit.sessionId,
				broadcastId: commit.broadcastId,
				broadcastSequence: commit.broadcastSequence,
				commitOrdinal: commit.commitOrdinal,
				commitId: commit.commitId,
				sequence: commit.sequence,
				sourceText: commit.sourceText,
				sourceLanguage: commit.sourceLanguage,
				speakerId: commit.speakerId,
				entities: commit.entities,
				status: finalStatus,
				translations: finalTranslations,
				acceptedCommitId: commit._id,
				error: finalError,
			};

			this.segments.set(segmentId, segment);
			commit.segmentId = segmentId;
		}

		commit.status = finalStatus;
		commit.completedTargetCount = completedCount;
		commit.failedTargetCount = failedCount;
		commit.error = finalError;

		if (!hadSegment && commit.targetCount > 0) {
			broadcast.pendingCommitCount = Math.max(
				0,
				broadcast.pendingCommitCount - 1,
			);

			if (
				broadcast.status === "stopping" &&
				broadcast.finalCommitOrdinal !== undefined &&
				broadcast.finalCommitOrdinal <= broadcast.lastCommitOrdinal &&
				broadcast.pendingCommitCount === 0
			) {
				broadcast.status = "sealed";
				broadcast.sealedAt = Date.now();
			}
		}
	}

	releaseHeldTranslations(): number {
		const queued = this.heldCommitIds.splice(0);

		for (const commitId of queued) {
			this.completeAcceptedCommit(commitId, false);
		}

		return queued.length;
	}

	markBroadcastLostBySlug(slug: string): { broadcastId: string } | null {
		let targetSession: StoredSession | undefined;

		for (const session of this.sessions.values()) {
			if (session.slug === slug) {
				targetSession = session;
				break;
			}
		}

		if (!targetSession) return null;

		const unresolved = this.findUnresolvedBroadcast(targetSession._id);

		if (unresolved?.status !== "active") return null;

		unresolved.status = "lost";

		return { broadcastId: unresolved._id };
	}

	bumpGlossaryRevisionBySlug(
		slug: string,
		mappings: TranslationMapping[],
	): RevisionIdResult {
		let targetSession: StoredSession | undefined;

		for (const session of this.sessions.values()) {
			if (session.slug === slug) {
				targetSession = session;
				break;
			}
		}

		if (!targetSession) {
			throw new MockConvexBackendError("not_found", "Session not found");
		}

		const audienceLanguages = normalizeLanguageList(
			targetSession.audienceLanguages,
		);

		const canonical = canonicalizeTranslationMappings(
			mappings,
			audienceLanguages,
		);

		const revisionId = this.nextMappingRevision(targetSession._id, canonical);
		targetSession.translationMappingRevisionId = revisionId;

		return { revisionId };
	}

	inspect() {
		return {
			users: Array.from(this.users.values()).map((user) => ({
				_id: user._id,
				email: user.email,
			})),
			sessions: Array.from(this.sessions.values()),
			broadcasts: Array.from(this.broadcasts.values()),
			acceptedCommits: Array.from(this.acceptedCommits.values()),
			segments: Array.from(this.segments.values()),
			mappingRevisions: Array.from(this.mappingRevisions.values()),
			heldCommitIds: [...this.heldCommitIds],
			translationMode: this.translationMode,
		};
	}

	runQuery(udfPath: string, args: ConvexObject, userId: string | null): Value {
		const path = normalizeUdfPath(udfPath);

		switch (path) {
			case "users:accountState": {
				const hasAccount = this.users.size > 0;

				return {
					hasAccount,
					signupAllowed: !hasAccount || this.allowSignup,
				};
			}

			case "users:isOperator": {
				return userId !== null && this.users.has(userId);
			}

			case "users:me": {
				if (!userId) return null;
				const user = this.users.get(userId);

				if (!user) return null;

				return { email: user.email };
			}

			case "sessions:listMine": {
				if (!userId || !this.users.has(userId)) return null;

				const owned: StoredSession[] = [];

				for (const session of this.sessions.values()) {
					if (session.ownerId === userId) {
						owned.push(session);
					}
				}

				owned.sort((a, b) => b._creationTime - a._creationTime);

				return owned.map((session) => this.toSessionView(session));
			}

			case "sessions:getBySlug": {
				const slug = readString(args, "slug");

				for (const session of this.sessions.values()) {
					if (
						session.slug === slug &&
						session.deletionRequestedAt === undefined
					) {
						return this.toPublicSessionView(session);
					}
				}

				return null;
			}

			case "sessions:getMineBySlug": {
				if (!userId || !this.users.has(userId)) return null;
				const slug = readString(args, "slug");

				for (const session of this.sessions.values()) {
					if (session.slug === slug && session.ownerId === userId) {
						return this.toSessionView(session);
					}
				}

				return null;
			}

			case "sessions:getKeytermLibrary": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				this.getOwnedSession(sessionId, ownerId);

				const library = this.keytermLibraries.get(sessionId);

				return {
					termsText: library?.termsText ?? "",
					termCount: library?.termCount ?? 0,
				};
			}

			case "segments:listBySession": {
				const sessionId = readString(args, "sessionId");
				const pagination = readPaginationOpts(args);
				const session = this.sessions.get(sessionId);

				if (!session || session.deletionRequestedAt !== undefined) {
					return {
						page: [],
						isDone: true,
						continueCursor: "",
						pageStatus: null,
						splitCursor: null,
					};
				}

				const list: StoredSegment[] = [];

				for (const segment of this.segments.values()) {
					if (segment.sessionId === sessionId) {
						list.push(segment);
					}
				}

				list.sort((a, b) => b.sequence - a.sequence);

				const offset = pagination.cursor ? Number(pagination.cursor) : 0;
				const slice = list.slice(offset, offset + pagination.numItems);
				const nextOffset = offset + slice.length;
				const isDone = nextOffset >= list.length;

				return {
					page: slice.map((segment) => {
						const record: PublicSegmentRecord = {
							_id: segment._id,
							_creationTime: segment._creationTime,
							sessionId: segment.sessionId,
							broadcastId: segment.broadcastId,
							sourceText: segment.sourceText,
							sourceLanguage: segment.sourceLanguage,
							status: segment.status,
							translations: { ...segment.translations },
						};

						if (segment.speakerId !== undefined) {
							record.speakerId = segment.speakerId;
						}

						if (segment.error !== undefined) {
							record.error = segment.error;
						}

						return record;
					}),
					isDone,
					continueCursor: isDone ? "" : String(nextOffset),
					pageStatus: null,
					splitCursor: null,
				};
			}

			case "segments:transcriptText": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				this.getAvailableOwnedSession(sessionId, ownerId);

				const list: StoredSegment[] = [];

				for (const segment of this.segments.values()) {
					if (segment.sessionId === sessionId) {
						list.push(segment);
					}
				}

				list.sort((a, b) => a.sequence - b.sequence);

				return list.map((segment) => segment.sourceText).join("\n");
			}

			case "captions:listOperatorCommits": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				this.getOwnedSession(sessionId, ownerId);
				const pagination = readPaginationOpts(args);

				const list: StoredAcceptedCommit[] = [];

				for (const commit of this.acceptedCommits.values()) {
					if (commit.sessionId === sessionId) {
						list.push(commit);
					}
				}

				list.sort((a, b) => b.sequence - a.sequence);

				const offset = pagination.cursor ? Number(pagination.cursor) : 0;
				const slice = list.slice(offset, offset + pagination.numItems);
				const nextOffset = offset + slice.length;
				const isDone = nextOffset >= list.length;

				return {
					page: slice.map((commit) => {
						const segment = commit.segmentId
							? this.segments.get(commit.segmentId)
							: undefined;

						const record: OperatorCommitViewRecord = {
							acceptedCommitId: commit._id,
							commitId: commit.commitId,
							sessionId: commit.sessionId,
							broadcastId: commit.broadcastId,
							broadcastSequence: commit.broadcastSequence,
							commitOrdinal: commit.commitOrdinal,
							sequence: commit.sequence,
							sourceText: commit.sourceText,
							sourceLanguage: commit.sourceLanguage,
							translationTargets: [...commit.translationTargets],
							status: commit.status,
							targetCount: commit.targetCount,
							completedTargetCount: commit.completedTargetCount,
							failedTargetCount: commit.failedTargetCount,
							translations: segment ? { ...segment.translations } : {},
							segmentId: commit.segmentId ?? null,
							segmentStatus: segment?.status ?? null,
						};

						const speakerId = commit.speakerId ?? segment?.speakerId;

						if (speakerId !== undefined) record.speakerId = speakerId;

						const entities = commit.entities ?? segment?.entities;

						if (entities !== undefined) {
							record.entities = entities.map((entity) => ({ ...entity }));
						}

						const error = commit.error ?? segment?.error;

						if (error) record.error = error;

						return record;
					}),
					isDone,
					continueCursor: isDone ? "" : String(nextOffset),
					pageStatus: null,
					splitCursor: null,
				};
			}

			case "broadcasts:listSpeakersBySession": {
				const sessionId = readString(args, "sessionId");
				const session = this.sessions.get(sessionId);

				if (!session || session.deletionRequestedAt !== undefined) {
					return {};
				}

				const result: ConvexObject = {};

				for (const row of this.broadcastSpeakers.values()) {
					if (row.sessionId === sessionId) {
						result[row.broadcastId] = {
							aliases: { ...row.aliases },
							names: { ...row.names },
						};
					}
				}

				return result;
			}

			default:
				throw new MockConvexBackendError(
					"unknown_query",
					`Unhandled query: ${path}`,
				);
		}
	}

	runMutation(
		udfPath: string,
		args: ConvexObject,
		userId: string | null,
	): Value {
		const path = normalizeUdfPath(udfPath);

		try {
			return this.executeMutation(path, args, userId);
		} catch (error) {
			if (error instanceof ConvexError) {
				const data = error.data;

				const code =
					isConvexObject(data) && Predicate.isString(data.code)
						? data.code
						: "convex_error";

				const message =
					isConvexObject(data) && Predicate.isString(data.message)
						? data.message
						: error.message;

				throw new MockConvexBackendError(code, message);
			}

			throw error;
		}
	}

	private executeMutation(
		path: string,
		args: ConvexObject,
		userId: string | null,
	): Value {
		switch (path) {
			case "sessions:create": {
				const ownerId = this.requireOperatorId(userId);
				const rawTitle = readString(args, "title");
				const title = rawTitle.trim() || "Untitled";

				const audienceLanguages = validateAudienceLanguages(
					readStringArray(args, "audienceLanguages"),
				);

				const mappings = canonicalizeTranslationMappings(
					readTranslationMappings(args.translationMappings),
					audienceLanguages,
				);

				const slug = this.uniqueSlug(title);
				const sessionId = this.nextId("sess");

				const session: StoredSession = {
					_id: sessionId,
					_creationTime: Date.now(),
					title,
					slug,
					ownerId,
					description: readOptionalString(args, "description"),
					eventDate: readOptionalNumber(args, "eventDate"),
					audienceLanguages,
					lastCommitSequence: 0,
					lastBroadcastSequence: 0,
				};

				this.sessions.set(sessionId, session);

				if (mappings.length > 0) {
					session.translationMappingRevisionId = this.nextMappingRevision(
						sessionId,
						mappings,
					);
				}

				return { slug };
			}

			case "sessions:updateTitle": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				const session = this.getAvailableOwnedSession(sessionId, ownerId);
				session.title = readString(args, "title").trim() || "Untitled";

				return null;
			}

			case "sessions:updateDescription": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				const session = this.getAvailableOwnedSession(sessionId, ownerId);

				session.description =
					readString(args, "description").trim() || undefined;

				return null;
			}

			case "sessions:updateLanguages": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				const session = this.getAvailableOwnedSession(sessionId, ownerId);

				const audienceLanguages = validateAudienceLanguages(
					readStringArray(args, "audienceLanguages"),
				);

				const currentRevision = session.translationMappingRevisionId
					? this.mappingRevisions.get(session.translationMappingRevisionId)
					: undefined;

				const mappings = canonicalizeTranslationMappings(
					filterMappingsForAudience(
						currentRevision?.mappings ?? [],
						audienceLanguages,
					),
					audienceLanguages,
				);

				if (
					!currentRevision ||
					!canonicalTranslationMappingsEqual(currentRevision.mappings, mappings)
				) {
					session.translationMappingRevisionId =
						mappings.length > 0
							? this.nextMappingRevision(sessionId, mappings)
							: undefined;
				}

				session.audienceLanguages = audienceLanguages;

				return null;
			}

			case "sessions:updateTranslationMappings": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				const session = this.getAvailableOwnedSession(sessionId, ownerId);

				const audienceLanguages = normalizeLanguageList(
					session.audienceLanguages,
				);

				const mappings = canonicalizeTranslationMappings(
					readTranslationMappings(args.translationMappings),
					audienceLanguages,
				);

				const currentRevisionId = session.translationMappingRevisionId ?? null;

				const expectedRevisionId =
					args.expectedRevisionId === null
						? null
						: (readOptionalString(args, "expectedRevisionId") ?? null);

				if (expectedRevisionId !== currentRevisionId) {
					throw new MockConvexBackendError(
						"mapping_revision_conflict",
						"Glossary changed elsewhere. Reload it before saving.",
					);
				}

				const currentRevision = currentRevisionId
					? this.mappingRevisions.get(currentRevisionId)
					: undefined;

				if (
					currentRevision &&
					canonicalTranslationMappingsEqual(currentRevision.mappings, mappings)
				) {
					return { revisionId: currentRevision._id, changed: false };
				}

				if (!currentRevision && mappings.length === 0) {
					return { revisionId: null, changed: false };
				}

				if (mappings.length === 0) {
					session.translationMappingRevisionId = undefined;

					return { revisionId: null, changed: true };
				}

				const revisionId = this.nextMappingRevision(sessionId, mappings);
				session.translationMappingRevisionId = revisionId;

				return { revisionId, changed: true };
			}

			case "sessions:updateSpeechConfig": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				const session = this.getAvailableOwnedSession(sessionId, ownerId);
				const rawConfig = args.speechConfig;

				// SAFETY: resolveSessionSpeechConfig validates and falls back per field.
				const partialSpeechConfig = isConvexObject(rawConfig)
					? (rawConfig as Partial<SessionSpeechConfig>)
					: undefined;

				const normalized = resolveSessionSpeechConfig(partialSpeechConfig);

				session.speechConfig = normalized;

				return { ...normalized };
			}

			case "sessions:updateKeytermLibrary": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				this.getAvailableOwnedSession(sessionId, ownerId);
				const termsText = readString(args, "termsText");
				const parsed = parseAndValidateKeytermLibrary(termsText);

				if (!parsed.ok) {
					throw new MockConvexBackendError(parsed.code, parsed.message);
				}

				if (parsed.terms.length === 0) {
					this.keytermLibraries.delete(sessionId);

					return { termCount: 0 };
				}

				this.keytermLibraries.set(sessionId, {
					sessionId,
					termsText: parsed.normalizedText,
					termCount: parsed.terms.length,
				});

				return { termCount: parsed.terms.length };
			}

			case "sessions:deleteSession": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				const session = this.getOwnedSession(sessionId, ownerId);

				if (this.findUnresolvedBroadcast(sessionId)) {
					throw new MockConvexBackendError(
						"invalid_session_transition",
						"Resolve the active or Lost Broadcast before deleting the Session",
					);
				}

				for (const commit of this.acceptedCommits.values()) {
					if (commit.sessionId === sessionId && commit.status === "pending") {
						throw new MockConvexBackendError(
							"session_busy",
							"Wait for active translations to finish before deleting",
						);
					}
				}

				this.sessions.delete(session._id);

				return null;
			}

			case "broadcasts:start": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				const session = this.getAvailableOwnedSession(sessionId, ownerId);

				if (this.findUnresolvedBroadcast(sessionId)) {
					throw new MockConvexBackendError(
						"session_busy",
						"The Session already has an unresolved Broadcast",
					);
				}

				const sequence = session.lastBroadcastSequence + 1;
				const startedAt = Date.now();
				const broadcastId = this.nextId("bcast");

				this.broadcasts.set(broadcastId, {
					_id: broadcastId,
					sessionId,
					sequence,
					status: "active",
					startedAt,
					lastHeartbeatAt: startedAt,
					lastCommitOrdinal: 0,
					pendingCommitCount: 0,
				});

				session.lastBroadcastSequence = sequence;
				session.lastActivityAt = startedAt;

				return {
					broadcastId,
					sequence,
					status: "active",
					lastCommitOrdinal: 0,
				};
			}

			case "broadcasts:heartbeat": {
				const ownerId = this.requireOperatorId(userId);
				const broadcastId = readString(args, "broadcastId");
				const broadcast = this.getOwnedBroadcast(broadcastId, ownerId);

				if (broadcast.status === "active") {
					broadcast.lastHeartbeatAt = Date.now();
				}

				return null;
			}

			case "broadcasts:resume": {
				const ownerId = this.requireOperatorId(userId);
				const broadcastId = readString(args, "broadcastId");
				const broadcast = this.getOwnedBroadcast(broadcastId, ownerId);

				if (broadcast.status === "active") {
					return toBroadcastResultValue(broadcast);
				}

				if (broadcast.status !== "lost") {
					throw new MockConvexBackendError(
						"broadcast_not_lost",
						"Only a Lost Broadcast can be resumed",
					);
				}

				this.getAvailableOwnedSession(broadcast.sessionId, ownerId);
				broadcast.status = "active";
				broadcast.lastHeartbeatAt = Date.now();

				return toBroadcastResultValue(broadcast);
			}

			case "broadcasts:stop": {
				const ownerId = this.requireOperatorId(userId);
				const broadcastId = readString(args, "broadcastId");
				const broadcast = this.getOwnedBroadcast(broadcastId, ownerId);

				const finalCommitOrdinal =
					readOptionalNumber(args, "finalCommitOrdinal") ??
					broadcast.lastCommitOrdinal;

				if (broadcast.status === "sealed") {
					return toBroadcastResultValue(broadcast);
				}

				if (broadcast.status === "lost") {
					throw new MockConvexBackendError(
						"broadcast_not_active",
						"Resume or abandon the Lost Broadcast before stopping it",
					);
				}

				if (finalCommitOrdinal !== broadcast.lastCommitOrdinal) {
					throw new MockConvexBackendError(
						"broadcast_conflict",
						"Final commit ordinal conflicts with the Broadcast state",
					);
				}

				const session = this.getAvailableOwnedSession(
					broadcast.sessionId,
					ownerId,
				);

				const stoppedAt = Date.now();
				const drained = broadcast.pendingCommitCount === 0;
				broadcast.finalCommitOrdinal = finalCommitOrdinal;
				broadcast.status = drained ? "sealed" : "stopping";

				if (drained) {
					broadcast.sealedAt = stoppedAt;
				}

				session.lastActivityAt = stoppedAt;

				return toBroadcastResultValue(broadcast);
			}

			case "broadcasts:abandon": {
				const ownerId = this.requireOperatorId(userId);
				const broadcastId = readString(args, "broadcastId");
				const broadcast = this.getOwnedBroadcast(broadcastId, ownerId);

				if (broadcast.status === "sealed") {
					return toBroadcastResultValue(broadcast);
				}

				if (broadcast.status !== "lost") {
					throw new MockConvexBackendError(
						"broadcast_not_lost",
						"Only a Lost Broadcast can be abandoned",
					);
				}

				const session = this.getAvailableOwnedSession(
					broadcast.sessionId,
					ownerId,
				);

				const stoppedAt = Date.now();
				const drained = broadcast.pendingCommitCount === 0;
				broadcast.finalCommitOrdinal = broadcast.lastCommitOrdinal;
				broadcast.status = drained ? "sealed" : "stopping";

				if (drained) {
					broadcast.sealedAt = stoppedAt;
				}

				session.lastActivityAt = stoppedAt;

				return toBroadcastResultValue(broadcast);
			}

			case "broadcasts:syncSpeakers": {
				const ownerId = this.requireOperatorId(userId);
				const broadcastId = readString(args, "broadcastId");
				const broadcast = this.getOwnedBroadcast(broadcastId, ownerId);

				this.broadcastSpeakers.set(broadcast._id, {
					sessionId: broadcast.sessionId,
					broadcastId: broadcast._id,
					aliases: readStringRecord(args, "aliases"),
					names: readStringRecord(args, "names"),
				});

				return null;
			}

			case "captions:acceptCommit": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				const broadcastId = readString(args, "broadcastId");
				const commitOrdinal = readNumber(args, "commitOrdinal");
				const commitId = readString(args, "commitId").trim();
				const sourceText = readString(args, "sourceText").trim();
				const rawSourceLanguage = readString(args, "sourceLanguage").trim();
				const speakerId = readOptionalString(args, "speakerId");
				const entities = readEntities(args.entities);

				const session = this.getAvailableOwnedSession(sessionId, ownerId);

				if (!commitId) {
					throw new MockConvexBackendError(
						"invalid_commit_id",
						"Commit ID is required",
					);
				}

				if (!sourceText) {
					throw new MockConvexBackendError(
						"invalid_transcript",
						"Empty transcript",
					);
				}

				const sourceLanguage = resolveSourceLanguage(
					rawSourceLanguage || undefined,
					session.audienceLanguages[0],
				);

				for (const existing of this.acceptedCommits.values()) {
					if (existing.commitId === commitId) {
						if (
							existing.sessionId !== sessionId ||
							existing.broadcastId !== broadcastId ||
							existing.commitOrdinal !== commitOrdinal ||
							existing.sourceText !== sourceText ||
							existing.sourceLanguage !== sourceLanguage
						) {
							throw new MockConvexBackendError(
								"commit_conflict",
								"Commit ID is already used for a different snapshot",
							);
						}

						return {
							acceptedCommitId: existing._id,
							commitId: existing.commitId,
							status: existing.status,
							sequence: existing.sequence,
							targetCount: existing.targetCount,
							completedTargetCount: existing.completedTargetCount,
							failedTargetCount: existing.failedTargetCount,
							segmentId: existing.segmentId ?? null,
						};
					}
				}

				const broadcast = this.broadcasts.get(broadcastId);

				if (!broadcast || broadcast.sessionId !== sessionId) {
					throw new MockConvexBackendError(
						"broadcast_not_found",
						"Broadcast not found",
					);
				}

				if (broadcast.status !== "active") {
					throw new MockConvexBackendError(
						"broadcast_not_active",
						"Broadcast is no longer active",
					);
				}

				if (commitOrdinal !== broadcast.lastCommitOrdinal + 1) {
					throw new MockConvexBackendError(
						"broadcast_conflict",
						"Commit ordinal is not the next position",
					);
				}

				const translationTargets = computeTranslationTargets(
					session.audienceLanguages,
					sourceLanguage,
				);

				broadcast.lastCommitOrdinal = commitOrdinal;

				if (translationTargets.length > 0) {
					broadcast.pendingCommitCount += 1;
				}

				const sequence = session.lastCommitSequence + 1;
				session.lastCommitSequence = sequence;
				session.lastActivityAt = Date.now();

				const acceptedCommitId = this.nextId("commit");

				const commit: StoredAcceptedCommit = {
					_id: acceptedCommitId,
					sessionId,
					broadcastId,
					broadcastSequence: broadcast.sequence,
					commitOrdinal,
					commitId,
					sequence,
					sourceText,
					sourceLanguage,
					speakerId,
					entities,
					translationTargets,
					translationMappingRevisionId: session.translationMappingRevisionId,
					targetCount: translationTargets.length,
					completedTargetCount: 0,
					failedTargetCount: 0,
					status: "pending",
				};

				this.acceptedCommits.set(acceptedCommitId, commit);

				for (const targetLanguage of translationTargets) {
					const targetId = this.nextId("target");

					this.acceptedCommitTargets.set(targetId, {
						_id: targetId,
						acceptedCommitId,
						sessionId,
						targetLanguage,
						status: "pending",
					});
				}

				if (translationTargets.length === 0) {
					this.completeAcceptedCommit(acceptedCommitId, false);
				} else if (this.translationMode === "hold") {
					this.heldCommitIds.push(acceptedCommitId);
				} else if (this.translationMode === "fail-next") {
					this.translationMode = "instant";
					this.completeAcceptedCommit(acceptedCommitId, true);
				} else {
					this.completeAcceptedCommit(acceptedCommitId, false);
				}

				return {
					acceptedCommitId: commit._id,
					commitId: commit.commitId,
					status: commit.status,
					sequence: commit.sequence,
					targetCount: commit.targetCount,
					completedTargetCount: commit.completedTargetCount,
					failedTargetCount: commit.failedTargetCount,
					segmentId: commit.segmentId ?? null,
				};
			}

			case "captions:attachCommitMetadata": {
				const ownerId = this.requireOperatorId(userId);
				const sessionId = readString(args, "sessionId");
				const commitId = readString(args, "commitId");
				this.getAvailableOwnedSession(sessionId, ownerId);

				for (const commit of this.acceptedCommits.values()) {
					if (commit.sessionId === sessionId && commit.commitId === commitId) {
						const speakerId = readOptionalString(args, "speakerId");
						const entities = readEntities(args.entities);

						if (speakerId) commit.speakerId = speakerId;

						if (entities) commit.entities = entities;

						if (commit.segmentId) {
							const segment = this.segments.get(commit.segmentId);

							if (segment) {
								if (speakerId) segment.speakerId = speakerId;

								if (entities) segment.entities = entities;
							}
						}

						break;
					}
				}

				return null;
			}

			case "captions:retryCommit": {
				const ownerId = this.requireOperatorId(userId);
				const acceptedCommitId = readString(args, "acceptedCommitId");
				const commit = this.acceptedCommits.get(acceptedCommitId);

				if (!commit) {
					throw new MockConvexBackendError(
						"commit_not_found",
						"Accepted commit not found",
					);
				}

				this.getAvailableOwnedSession(commit.sessionId, ownerId);

				if (commit.status === "failed") {
					commit.status = "pending";
					commit.failedTargetCount = 0;
					commit.error = undefined;

					for (const target of this.acceptedCommitTargets.values()) {
						if (
							target.acceptedCommitId === commit._id &&
							target.status === "failed"
						) {
							target.status = "pending";
							target.error = undefined;
						}
					}

					if (this.translationMode === "hold") {
						this.heldCommitIds.push(commit._id);
					} else {
						this.completeAcceptedCommit(commit._id, false);
					}
				}

				return {
					acceptedCommitId: commit._id,
					commitId: commit.commitId,
					status: commit.status,
					sequence: commit.sequence,
					targetCount: commit.targetCount,
					completedTargetCount: commit.completedTargetCount,
					failedTargetCount: commit.failedTargetCount,
					segmentId: commit.segmentId ?? null,
				};
			}

			default:
				throw new MockConvexBackendError(
					"unknown_mutation",
					`Unhandled mutation: ${path}`,
				);
		}
	}

	runAction(
		udfPath: string,
		args: ConvexObject,
		userId: string | null,
		activeToken: string | null,
	): Value {
		const path = normalizeUdfPath(udfPath);

		switch (path) {
			case "auth:signIn": {
				const refreshToken = readOptionalString(args, "refreshToken");

				if (refreshToken !== undefined) {
					const existing = this.tokensByRefresh.get(refreshToken);

					if (!existing) {
						return { tokens: null };
					}

					const tokens = this.issueTokensForUser(existing.userId);

					return { tokens };
				}

				const rawParams = args.params;

				if (!isConvexObject(rawParams)) {
					throw new MockConvexBackendError(
						"invalid_credentials",
						"Invalid credentials",
					);
				}

				const flow = readString(rawParams, "flow");
				const rawEmail = readString(rawParams, "email");
				const password = readString(rawParams, "password");

				if (password.length < 8) {
					throw new MockConvexBackendError(
						"invalid_password",
						"Invalid password",
					);
				}

				let email: string;

				try {
					email = parseEmail(rawEmail);
				} catch {
					throw new MockConvexBackendError("invalid_email", "Invalid email");
				}

				if (flow === "signUp") {
					const canSignUp = this.users.size === 0 || this.allowSignup;

					if (!canSignUp) {
						throw new MockConvexBackendError(
							"signup_disabled",
							"Sign up is disabled",
						);
					}

					for (const user of this.users.values()) {
						if (user.email === email) {
							throw new MockConvexBackendError(
								"invalid_credentials",
								"Invalid credentials",
							);
						}
					}

					const newUserId = this.nextId("user");

					this.users.set(newUserId, {
						_id: newUserId,
						email,
						passwordHash: hashPassword(password),
						createdAt: Date.now(),
					});

					return { tokens: this.issueTokensForUser(newUserId) };
				}

				let foundUser: StoredUser | undefined;

				for (const user of this.users.values()) {
					if (user.email === email) {
						foundUser = user;
						break;
					}
				}

				if (!foundUser || foundUser.passwordHash !== hashPassword(password)) {
					throw new MockConvexBackendError(
						"invalid_credentials",
						"Invalid credentials",
					);
				}

				if (flow === "changePassword") {
					const newPassword = readString(rawParams, "newPassword");

					if (newPassword.length < 8) {
						throw new MockConvexBackendError(
							"invalid_password",
							"Invalid password",
						);
					}

					foundUser.passwordHash = hashPassword(newPassword);
				}

				return { tokens: this.issueTokensForUser(foundUser._id) };
			}

			case "auth:signOut": {
				if (activeToken) {
					const record = this.tokensByAccess.get(activeToken);

					if (record) {
						this.tokensByAccess.delete(record.token);
						this.tokensByRefresh.delete(record.refreshToken);
					}
				}

				return null;
			}

			case "scribe:getScribeToken": {
				this.requireOperatorId(userId);
				this.tokenCounter += 1;

				return { token: `e2e-scribe-token-${this.tokenCounter}` };
			}

			default:
				throw new MockConvexBackendError(
					"unknown_action",
					`Unhandled action: ${path}`,
				);
		}
	}
}
