import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const segmentStatusValidator = v.union(
	v.literal("translated"),
	v.literal("failed"),
);

export const acceptedCommitStatusValidator = v.union(
	v.literal("pending"),
	v.literal("translated"),
	v.literal("failed"),
);

export const acceptedCommitTargetStatusValidator = v.union(
	v.literal("pending"),
	v.literal("translated"),
	v.literal("failed"),
);

export const broadcastStatusValidator = v.union(
	v.literal("active"),
	v.literal("lost"),
	v.literal("stopping"),
	v.literal("sealed"),
);

export const speechCommitStrategyValidator = v.union(
	v.literal("turn_prediction"),
	v.literal("vad"),
);

export const speechEntityCategoryValidator = v.union(
	v.literal("off"),
	v.literal("pii"),
	v.literal("phi"),
	v.literal("pci"),
	v.literal("all"),
);

export const speechEntityRedactionModeValidator = v.union(
	v.literal("enumerated_entity_type"),
	v.literal("entity_type"),
	v.literal("redacted"),
);

export const speechConfigValidator = v.object({
	commitStrategy: speechCommitStrategyValidator,
	multilangMode: v.boolean(),
	diarize: v.boolean(),
	inferSpeakerNames: v.boolean(),
	filterBackgroundAudio: v.boolean(),
	noVerbatim: v.boolean(),
	entityDetection: speechEntityCategoryValidator,
	entityRedaction: speechEntityCategoryValidator,
	entityRedactionMode: speechEntityRedactionModeValidator,
	transcriptEdit: v.string(),
});

export const detectedEntityValidator = v.object({
	text: v.string(),
	entityType: v.string(),
	startChar: v.number(),
	endChar: v.number(),
});

export const broadcastSpeakerStateValidator = v.object({
	aliases: v.record(v.string(), v.string()),
	names: v.record(v.string(), v.string()),
});

export const translationMappingValidator = v.object({
	term: v.string(),
	targetLanguage: v.string(),
	translation: v.string(),
});

export const translationMappingRevisionTableValidator = v.object({
	sessionId: v.id("sessions"),
	revision: v.number(),
	mappings: v.array(translationMappingValidator),
});

export const sessionTableValidator = v.object({
	title: v.string(),
	slug: v.string(),
	ownerId: v.id("users"),
	description: v.optional(v.string()),
	eventDate: v.optional(v.number()),
	audienceLanguages: v.array(v.string()),
	lastCommitSequence: v.number(),
	lastBroadcastSequence: v.number(),
	deletionRequestedAt: v.optional(v.number()),
	translationMappingRevisionId: v.optional(v.id("translationMappingRevisions")),
	speechConfig: v.optional(speechConfigValidator),
	lastActivityAt: v.optional(v.number()),
});

export const sessionDocValidator = sessionTableValidator.extend({
	_id: v.id("sessions"),
	_creationTime: v.number(),
});

export const acceptedCommitTableValidator = v.object({
	sessionId: v.id("sessions"),
	broadcastId: v.id("broadcasts"),
	broadcastSequence: v.number(),
	commitOrdinal: v.number(),
	commitId: v.string(),
	sequence: v.number(),
	sourceText: v.string(),
	sourceLanguage: v.string(),
	speakerId: v.optional(v.string()),
	entities: v.optional(v.array(detectedEntityValidator)),
	translationTargets: v.array(v.string()),
	translationMappingRevisionId: v.optional(v.id("translationMappingRevisions")),
	targetCount: v.number(),
	completedTargetCount: v.number(),
	failedTargetCount: v.number(),
	status: acceptedCommitStatusValidator,
	segmentId: v.optional(v.id("segments")),
	error: v.optional(v.string()),
});

export const acceptedCommitTargetTableValidator = v.object({
	acceptedCommitId: v.id("acceptedCommits"),
	sessionId: v.id("sessions"),
	targetLanguage: v.string(),
	status: acceptedCommitTargetStatusValidator,
	translation: v.optional(v.string()),
	error: v.optional(v.string()),
	workId: v.optional(v.string()),
	// Unwritten; kept so rows created before retry pools still validate.
	priority: v.optional(v.union(v.literal("live"), v.literal("retry"))),
	providerAttemptCount: v.optional(v.number()),
});

export default defineSchema({
	...authTables,
	sessions: defineTable(sessionTableValidator.fields)
		.index("by_slug", ["slug"])
		.index("by_owner", ["ownerId"]),
	sessionSlugs: defineTable({
		slug: v.string(),
		reservedAt: v.number(),
	}).index("by_slug", ["slug"]),
	translationMappingRevisions: defineTable(
		translationMappingRevisionTableValidator.fields,
	).index("by_session_id_and_revision", ["sessionId", "revision"]),
	sessionKeytermLibraries: defineTable({
		sessionId: v.id("sessions"),
		termsText: v.string(),
		termCount: v.number(),
	}).index("by_session_id", ["sessionId"]),
	broadcastSpeakers: defineTable({
		sessionId: v.id("sessions"),
		broadcastId: v.id("broadcasts"),
		aliases: v.record(v.string(), v.string()),
		names: v.record(v.string(), v.string()),
	})
		.index("by_session_id", ["sessionId"])
		.index("by_broadcast_id", ["broadcastId"]),
	acceptedCommits: defineTable(acceptedCommitTableValidator.fields)
		.index("by_session_id_and_commit_id", ["sessionId", "commitId"])
		.index("by_commit_id", ["commitId"])
		.index("by_session_id_and_sequence", ["sessionId", "sequence"])
		.index("by_session_id_and_status", ["sessionId", "status"]),
	acceptedCommitTargets: defineTable(acceptedCommitTargetTableValidator.fields)
		.index("by_session_id", ["sessionId"])
		.index("by_accepted_commit_id_and_target_language", [
			"acceptedCommitId",
			"targetLanguage",
		])
		.index("by_accepted_commit_id_and_status", ["acceptedCommitId", "status"])
		.index("by_work_id", ["workId"]),
	broadcasts: defineTable({
		sessionId: v.id("sessions"),
		sequence: v.number(),
		status: broadcastStatusValidator,
		startedAt: v.number(),
		lastHeartbeatAt: v.number(),
		lastCommitOrdinal: v.number(),
		pendingCommitCount: v.number(),
		finalCommitOrdinal: v.optional(v.number()),
		sealedAt: v.optional(v.number()),
	})
		.index("by_session_id_and_sequence", ["sessionId", "sequence"])
		.index("by_session_id_and_status", ["sessionId", "status"]),
	segments: defineTable({
		sessionId: v.id("sessions"),
		broadcastId: v.id("broadcasts"),
		broadcastSequence: v.number(),
		commitOrdinal: v.number(),
		commitId: v.string(),
		sequence: v.number(),
		sourceText: v.string(),
		sourceLanguage: v.string(),
		speakerId: v.optional(v.string()),
		entities: v.optional(v.array(detectedEntityValidator)),
		status: segmentStatusValidator,
		translations: v.record(v.string(), v.string()),
		acceptedCommitId: v.id("acceptedCommits"),
		error: v.optional(v.string()),
	}).index("by_session_id_and_sequence", ["sessionId", "sequence"]),
});
