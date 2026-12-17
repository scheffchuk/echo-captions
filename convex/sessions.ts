import { ConvexError, type Infer, v } from "convex/values";
import { parseAndValidateKeytermLibrary } from "../shared/keyterms";
import {
	resolveSessionSpeechConfig,
	type SessionSpeechConfig,
} from "../shared/speechConfig";
import {
	canonicalTranslationMappingsEqual,
	filterMappingsForAudience,
	type TranslationMapping,
} from "../shared/translationMappings";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
	internalMutation,
	type MutationCtx,
	mutation,
	type QueryCtx,
	query,
} from "./_generated/server";
import { getCurrentOperatorId, requireCurrentOperatorId } from "./lib/auth";
import {
	type projectBroadcast,
	readBroadcastProjection,
} from "./lib/broadcasts";
import {
	normalizeLanguageList,
	validateAudienceLanguages,
} from "./lib/languages";
import {
	getAvailableOwnedSession,
	getOwnedSession,
	uniqueSessionSlug,
} from "./lib/sessions";
import { canonicalizeTranslationMappings } from "./lib/translationMappings";
import {
	broadcastStatusValidator,
	sessionDocValidator,
	speechConfigValidator,
	translationMappingValidator,
} from "./schema";

const SESSION_DELETE_BATCH_SIZE = 100;

const eventFields = v.object({
	description: v.optional(v.string()),
	eventDate: v.optional(v.number()),
	audienceLanguages: v.array(v.string()),
	translationMappings: v.optional(v.array(translationMappingValidator)),
});

const sessionValidator = sessionDocValidator.extend({
	translationMappings: v.array(translationMappingValidator),
	keytermLibraryCount: v.number(),
});

const activeBroadcastValidator = v.union(
	v.object({
		_id: v.id("broadcasts"),
		sequence: v.number(),
		status: broadcastStatusValidator,
		startedAt: v.number(),
		lastCommitOrdinal: v.number(),
		finalCommitOrdinal: v.optional(v.number()),
	}),
	v.null(),
);

const sessionViewValidator = sessionValidator.extend({
	isLive: v.boolean(),
	activeBroadcast: activeBroadcastValidator,
});

const publicSessionValidator = sessionValidator
	.pick("_id", "title", "slug", "audienceLanguages", "description", "eventDate")
	.extend({
		isLive: v.boolean(),
		activeBroadcast: activeBroadcastValidator,
	});

type EventFields = Infer<typeof eventFields>;

async function getCurrentMappingRevision(
	ctx: MutationCtx,
	session: Doc<"sessions">,
) {
	if (session.translationMappingRevisionId === undefined) return null;

	const revision = await ctx.db.get(
		"translationMappingRevisions",
		session.translationMappingRevisionId,
	);

	if (!revision || revision.sessionId !== session._id) {
		throw new ConvexError({
			code: "mapping_validation_error",
			message: "The Session mapping revision is unavailable",
		});
	}

	return revision;
}

async function nextMappingRevision(
	ctx: MutationCtx,
	sessionId: Id<"sessions">,
	mappings: TranslationMapping[],
) {
	const latest = await ctx.db
		.query("translationMappingRevisions")
		.withIndex("by_session_id_and_revision", (q) =>
			q.eq("sessionId", sessionId),
		)
		.order("desc")
		.first();

	return await ctx.db.insert("translationMappingRevisions", {
		sessionId,
		revision: (latest?.revision ?? 0) + 1,
		mappings,
	});
}

async function createSession(
	ctx: MutationCtx,
	args: { title: string } & EventFields,
) {
	const ownerId = await requireCurrentOperatorId(ctx);
	const audienceLanguages = validateAudienceLanguages(args.audienceLanguages);

	const mappings = canonicalizeTranslationMappings(
		args.translationMappings ?? [],
		audienceLanguages,
	);

	const slug = await uniqueSessionSlug(ctx);
	const reservedAt = Date.now();

	const {
		title,
		translationMappings: _mappings,
		audienceLanguages: _audience,
		...rest
	} = args;

	await ctx.db.insert("sessionSlugs", { slug, reservedAt });

	const sessionId = await ctx.db.insert("sessions", {
		title: title.trim() || "Untitled",
		slug,
		ownerId,
		audienceLanguages,
		lastCommitSequence: 0,
		lastBroadcastSequence: 0,
		...rest,
	});

	if (mappings.length > 0) {
		const revisionId = await nextMappingRevision(ctx, sessionId, mappings);
		await ctx.db.patch(sessionId, { translationMappingRevisionId: revisionId });
	}

	return { slug };
}

async function getPublicBySlug(ctx: QueryCtx, slug: string) {
	const session = await ctx.db
		.query("sessions")
		.withIndex("by_slug", (q) => q.eq("slug", slug))
		.unique();

	if (!session || session.deletionRequestedAt !== undefined) return null;

	return {
		_id: session._id,
		title: session.title,
		slug: session.slug,
		audienceLanguages: normalizeLanguageList(session.audienceLanguages),
		description: session.description,
		eventDate: session.eventDate,
		...(await readBroadcastProjection(ctx, session._id, "public")),
	};
}

async function readSessionTranslationMappings(
	ctx: QueryCtx,
	session: Doc<"sessions">,
) {
	if (!session.translationMappingRevisionId) return [];

	const mappingRevision = await ctx.db.get(
		"translationMappingRevisions",
		session.translationMappingRevisionId,
	);

	if (!mappingRevision || mappingRevision.sessionId !== session._id) {
		throw new Error("Session mapping revision is unavailable");
	}

	return mappingRevision.mappings;
}

async function readKeytermLibraryCount(
	ctx: QueryCtx,
	sessionId: Id<"sessions">,
) {
	const library = await ctx.db
		.query("sessionKeytermLibraries")
		.withIndex("by_session_id", (q) => q.eq("sessionId", sessionId))
		.unique();

	return library?.termCount ?? 0;
}

function toSessionView(
	session: Doc<"sessions">,
	translationMappings: Doc<"translationMappingRevisions">["mappings"],
	keytermLibraryCount: number,
	broadcastProjection: ReturnType<typeof projectBroadcast>,
) {
	return {
		...session,
		translationMappings,
		keytermLibraryCount,
		...broadcastProjection,
	};
}

async function getSessionView(ctx: QueryCtx, session: Doc<"sessions">) {
	const [translationMappings, keytermLibraryCount, broadcastProjection] =
		await Promise.all([
			readSessionTranslationMappings(ctx, session),
			readKeytermLibraryCount(ctx, session._id),
			readBroadcastProjection(ctx, session._id, "owner"),
		]);

	return toSessionView(
		session,
		translationMappings,
		keytermLibraryCount,
		broadcastProjection,
	);
}

async function patchDescription(
	ctx: MutationCtx,
	sessionId: Id<"sessions">,
	description: string,
) {
	const ownerId = await requireCurrentOperatorId(ctx);
	await getAvailableOwnedSession(ctx, sessionId, ownerId);

	await ctx.db.patch(sessionId, {
		description: description.trim() || undefined,
	});

	return null;
}

async function patchTranslationMappings(
	ctx: MutationCtx,
	args: {
		sessionId: Id<"sessions">;
		translationMappings: TranslationMapping[];
		expectedRevisionId: Id<"translationMappingRevisions"> | null;
	},
) {
	const ownerId = await requireCurrentOperatorId(ctx);
	const session = await getAvailableOwnedSession(ctx, args.sessionId, ownerId);

	const audienceLanguages = normalizeLanguageList(session.audienceLanguages);

	const mappings = canonicalizeTranslationMappings(
		args.translationMappings,
		audienceLanguages,
	);

	const currentRevision = await getCurrentMappingRevision(ctx, session);
	const currentRevisionId = session.translationMappingRevisionId ?? null;

	if (args.expectedRevisionId !== currentRevisionId) {
		throw new ConvexError({
			code: "mapping_revision_conflict",
			message: "Glossary changed elsewhere. Reload it before saving.",
		});
	}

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
		await ctx.db.patch(args.sessionId, {
			translationMappingRevisionId: undefined,
		});

		return { revisionId: null, changed: true };
	}

	const revisionId = await nextMappingRevision(ctx, args.sessionId, mappings);
	await ctx.db.patch(args.sessionId, {
		translationMappingRevisionId: revisionId,
	});

	return { revisionId, changed: true };
}

async function patchLanguages(
	ctx: MutationCtx,
	args: {
		sessionId: Id<"sessions">;
		audienceLanguages: string[];
	},
) {
	const ownerId = await requireCurrentOperatorId(ctx);
	const session = await getAvailableOwnedSession(ctx, args.sessionId, ownerId);
	const audienceLanguages = validateAudienceLanguages(args.audienceLanguages);

	const currentRevision = await getCurrentMappingRevision(ctx, session);

	const mappings = canonicalizeTranslationMappings(
		filterMappingsForAudience(
			currentRevision?.mappings ?? [],
			audienceLanguages,
		),
		audienceLanguages,
	);

	let translationMappingRevisionId = session.translationMappingRevisionId;

	if (
		!currentRevision ||
		!canonicalTranslationMappingsEqual(currentRevision.mappings, mappings)
	) {
		translationMappingRevisionId =
			mappings.length > 0
				? await nextMappingRevision(ctx, args.sessionId, mappings)
				: undefined;
	}

	await ctx.db.patch(args.sessionId, {
		audienceLanguages,
		translationMappingRevisionId,
	});

	return null;
}

async function patchTitle(
	ctx: MutationCtx,
	sessionId: Id<"sessions">,
	title: string,
) {
	const ownerId = await requireCurrentOperatorId(ctx);
	await getAvailableOwnedSession(ctx, sessionId, ownerId);

	await ctx.db.patch(sessionId, {
		title: title.trim() || "Untitled",
	});

	return null;
}

async function patchSpeechConfig(
	ctx: MutationCtx,
	sessionId: Id<"sessions">,
	speechConfig: SessionSpeechConfig,
) {
	const ownerId = await requireCurrentOperatorId(ctx);
	await getAvailableOwnedSession(ctx, sessionId, ownerId);

	const normalized = resolveSessionSpeechConfig(speechConfig);

	await ctx.db.patch(sessionId, {
		speechConfig: normalized,
	});

	return normalized;
}

async function readKeytermLibrary(ctx: QueryCtx, sessionId: Id<"sessions">) {
	const ownerId = await requireCurrentOperatorId(ctx);
	await getOwnedSession(ctx, sessionId, ownerId);

	const library = await ctx.db
		.query("sessionKeytermLibraries")
		.withIndex("by_session_id", (q) => q.eq("sessionId", sessionId))
		.unique();

	return {
		termsText: library?.termsText ?? "",
		termCount: library?.termCount ?? 0,
	};
}

async function patchKeytermLibrary(
	ctx: MutationCtx,
	sessionId: Id<"sessions">,
	termsText: string,
) {
	const ownerId = await requireCurrentOperatorId(ctx);
	await getAvailableOwnedSession(ctx, sessionId, ownerId);

	const parsed = parseAndValidateKeytermLibrary(termsText);

	if (!parsed.ok) {
		throw new ConvexError({
			code: parsed.code,
			message: parsed.message,
		});
	}

	const existing = await ctx.db
		.query("sessionKeytermLibraries")
		.withIndex("by_session_id", (q) => q.eq("sessionId", sessionId))
		.unique();

	if (parsed.terms.length === 0) {
		if (existing) {
			await ctx.db.delete(existing._id);
		}

		return { termCount: 0 };
	}

	if (existing) {
		await ctx.db.patch(existing._id, {
			termsText: parsed.normalizedText,
			termCount: parsed.terms.length,
		});
	} else {
		await ctx.db.insert("sessionKeytermLibraries", {
			sessionId,
			termsText: parsed.normalizedText,
			termCount: parsed.terms.length,
		});
	}

	return { termCount: parsed.terms.length };
}

async function removeSession(ctx: MutationCtx, sessionId: Id<"sessions">) {
	const ownerId = await requireCurrentOperatorId(ctx);
	const session = await getOwnedSession(ctx, sessionId, ownerId);

	if (session.deletionRequestedAt !== undefined) return null;

	const [broadcastProjection, pendingAcceptedCommit, slugReservation] =
		await Promise.all([
			readBroadcastProjection(ctx, sessionId, "owner"),
			ctx.db
				.query("acceptedCommits")
				.withIndex("by_session_id_and_status", (q) =>
					q.eq("sessionId", sessionId).eq("status", "pending"),
				)
				.first(),
			ctx.db
				.query("sessionSlugs")
				.withIndex("by_slug", (q) => q.eq("slug", session.slug))
				.unique(),
		]);

	if (broadcastProjection.activeBroadcast) {
		throw new ConvexError({
			code: "invalid_session_transition",
			message:
				"Resolve the active or Lost Broadcast before deleting the Session",
		});
	}

	if (pendingAcceptedCommit) {
		throw new ConvexError({
			code: "session_busy",
			message: "Wait for active translations to finish before deleting",
		});
	}

	if (!slugReservation) {
		await ctx.db.insert("sessionSlugs", {
			slug: session.slug,
			reservedAt: Date.now(),
		});
	}

	await ctx.db.patch(sessionId, { deletionRequestedAt: Date.now() });
	await ctx.scheduler.runAfter(0, internal.sessions.deleteBatch, { sessionId });

	return null;
}

type SessionChildTable =
	| "segments"
	| "acceptedCommitTargets"
	| "acceptedCommits"
	| "broadcastSpeakers"
	| "broadcasts"
	| "sessionKeytermLibraries"
	| "translationMappingRevisions";

async function deleteSessionChildPage(
	ctx: MutationCtx,
	sessionId: Id<"sessions">,
	rows: ReadonlyArray<{ _id: Id<SessionChildTable> }>,
): Promise<boolean> {
	await Promise.all(
		rows
			.slice(0, SESSION_DELETE_BATCH_SIZE)
			.map((row) => ctx.db.delete(row._id)),
	);

	if (rows.length <= SESSION_DELETE_BATCH_SIZE) return false;

	await ctx.scheduler.runAfter(0, internal.sessions.deleteBatch, { sessionId });

	return true;
}

async function deleteSessionBatch(ctx: MutationCtx, sessionId: Id<"sessions">) {
	const session = await ctx.db.get("sessions", sessionId);

	if (!session || session.deletionRequestedAt === undefined) return null;

	const segments = await ctx.db
		.query("segments")
		.withIndex("by_session_id_and_sequence", (q) =>
			q.eq("sessionId", sessionId),
		)
		.take(SESSION_DELETE_BATCH_SIZE + 1);

	if (await deleteSessionChildPage(ctx, sessionId, segments)) return null;

	const acceptedCommitTargets = await ctx.db
		.query("acceptedCommitTargets")
		.withIndex("by_session_id", (q) => q.eq("sessionId", sessionId))
		.take(SESSION_DELETE_BATCH_SIZE + 1);

	if (await deleteSessionChildPage(ctx, sessionId, acceptedCommitTargets))
		return null;

	const acceptedCommits = await ctx.db
		.query("acceptedCommits")
		.withIndex("by_session_id_and_sequence", (q) =>
			q.eq("sessionId", sessionId),
		)
		.take(SESSION_DELETE_BATCH_SIZE + 1);

	if (await deleteSessionChildPage(ctx, sessionId, acceptedCommits))
		return null;

	const broadcastSpeakers = await ctx.db
		.query("broadcastSpeakers")
		.withIndex("by_session_id", (q) => q.eq("sessionId", sessionId))
		.take(SESSION_DELETE_BATCH_SIZE + 1);

	if (await deleteSessionChildPage(ctx, sessionId, broadcastSpeakers))
		return null;

	const broadcasts = await ctx.db
		.query("broadcasts")
		.withIndex("by_session_id_and_sequence", (q) =>
			q.eq("sessionId", sessionId),
		)
		.take(SESSION_DELETE_BATCH_SIZE + 1);

	if (await deleteSessionChildPage(ctx, sessionId, broadcasts)) return null;

	const keytermLibraries = await ctx.db
		.query("sessionKeytermLibraries")
		.withIndex("by_session_id", (q) => q.eq("sessionId", sessionId))
		.take(SESSION_DELETE_BATCH_SIZE + 1);

	if (await deleteSessionChildPage(ctx, sessionId, keytermLibraries))
		return null;

	const mappingRevisions = await ctx.db
		.query("translationMappingRevisions")
		.withIndex("by_session_id_and_revision", (q) =>
			q.eq("sessionId", sessionId),
		)
		.take(SESSION_DELETE_BATCH_SIZE + 1);

	if (await deleteSessionChildPage(ctx, sessionId, mappingRevisions))
		return null;

	await ctx.db.delete("sessions", sessionId);

	return null;
}

export const create = mutation({
	args: {
		title: v.string(),
		...eventFields.fields,
	},
	returns: v.object({ slug: v.string() }),
	handler: async (ctx, args) => createSession(ctx, args),
});

export const listMine = query({
	args: {},
	// null = signed out (logout re-runs this subscription); [] = no events
	returns: v.union(v.array(sessionViewValidator), v.null()),
	handler: async (ctx) => {
		const ownerId = await getCurrentOperatorId(ctx);

		if (!ownerId) {
			return null;
		}

		const sessions = await ctx.db
			.query("sessions")
			.withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
			.order("desc")
			.collect();

		return await Promise.all(
			sessions.map((session) => getSessionView(ctx, session)),
		);
	},
});

export const getBySlug = query({
	args: { slug: v.string() },
	returns: v.union(publicSessionValidator, v.null()),
	handler: async (ctx, args) => getPublicBySlug(ctx, args.slug),
});

export const getMineBySlug = query({
	args: { slug: v.string() },
	returns: v.union(sessionViewValidator, v.null()),
	handler: async (ctx, args) => {
		const ownerId = await getCurrentOperatorId(ctx);

		if (!ownerId) {
			return null;
		}

		const session = await ctx.db
			.query("sessions")
			.withIndex("by_slug", (q) => q.eq("slug", args.slug))
			.unique();

		if (!session || session.ownerId !== ownerId) return null;

		return await getSessionView(ctx, session);
	},
});

export const updateDescription = mutation({
	args: {
		sessionId: v.id("sessions"),
		description: v.string(),
	},
	returns: v.null(),
	handler: async (ctx, args) =>
		patchDescription(ctx, args.sessionId, args.description),
});

export const updateTranslationMappings = mutation({
	args: {
		sessionId: v.id("sessions"),
		translationMappings: v.array(translationMappingValidator),
		expectedRevisionId: v.union(v.id("translationMappingRevisions"), v.null()),
	},
	returns: v.object({
		revisionId: v.union(v.id("translationMappingRevisions"), v.null()),
		changed: v.boolean(),
	}),
	handler: async (ctx, args) => patchTranslationMappings(ctx, args),
});

export const updateLanguages = mutation({
	args: {
		sessionId: v.id("sessions"),
		audienceLanguages: v.array(v.string()),
	},
	returns: v.null(),
	handler: async (ctx, args) => patchLanguages(ctx, args),
});

export const updateTitle = mutation({
	args: {
		sessionId: v.id("sessions"),
		title: v.string(),
	},
	returns: v.null(),
	handler: async (ctx, args) => patchTitle(ctx, args.sessionId, args.title),
});

export const updateSpeechConfig = mutation({
	args: {
		sessionId: v.id("sessions"),
		speechConfig: speechConfigValidator,
	},
	returns: speechConfigValidator,
	handler: async (ctx, args) =>
		patchSpeechConfig(ctx, args.sessionId, args.speechConfig),
});

export const getKeytermLibrary = query({
	args: {
		sessionId: v.id("sessions"),
	},
	returns: v.object({
		termsText: v.string(),
		termCount: v.number(),
	}),
	handler: async (ctx, args) => readKeytermLibrary(ctx, args.sessionId),
});

export const updateKeytermLibrary = mutation({
	args: {
		sessionId: v.id("sessions"),
		termsText: v.string(),
	},
	returns: v.object({
		termCount: v.number(),
	}),
	handler: async (ctx, args) =>
		patchKeytermLibrary(ctx, args.sessionId, args.termsText),
});

export const deleteSession = mutation({
	args: {
		sessionId: v.id("sessions"),
	},
	returns: v.null(),
	handler: async (ctx, args) => removeSession(ctx, args.sessionId),
});

export const deleteBatch = internalMutation({
	args: { sessionId: v.id("sessions") },
	returns: v.null(),
	handler: async (ctx, args) => deleteSessionBatch(ctx, args.sessionId),
});
