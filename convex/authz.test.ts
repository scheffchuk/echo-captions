/// <reference types="vite/client" />
// @vitest-environment edge-runtime

import { register as registerWorkpool } from "@convex-dev/workpool/test";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { DEFAULT_SPEECH_CONFIG } from "../shared/speechConfig";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

function makeTest() {
	const t = convexTest(schema, modules);
	registerWorkpool(t, "captionWorkpool");
	registerWorkpool(t, "captionRetryWorkpool");

	return t;
}

type AuthzTest = ReturnType<typeof makeTest>;

function identityFor(userId: Id<"users">) {
	return {
		issuer: "https://auth.example",
		subject: `${userId}|authSessions:test-session`,
		tokenIdentifier: `https://auth.example|${userId}|authSessions:test-session`,
	};
}

async function seedOperators(t: AuthzTest) {
	const operatorId = await t.run(async (ctx) => {
		return await ctx.db.insert("users", {
			email: "operator@echo.example",
			name: "Operator",
		});
	});

	const otherUserId = await t.run(async (ctx) => {
		return await ctx.db.insert("users", {
			email: "other@echo.example",
			name: "Other user",
		});
	});

	const sessionId = await t.run(async (ctx) => {
		return await ctx.db.insert("sessions", {
			title: "Protected session",
			slug: "protected-session",
			ownerId: operatorId,
			audienceLanguages: ["en", "ja"],
			lastCommitSequence: 0,
			lastBroadcastSequence: 0,
			lastActivityAt: 1,
		});
	});

	return {
		operatorId,
		otherUserId,
		sessionId,
		operator: t.withIdentity(identityFor(operatorId)),
		other: t.withIdentity(identityFor(otherUserId)),
	};
}

async function seedBroadcastAndCommit(t: AuthzTest, sessionId: Id<"sessions">) {
	return await t.run(async (ctx) => {
		const broadcastId = await ctx.db.insert("broadcasts", {
			sessionId,
			sequence: 1,
			status: "active",
			startedAt: 10,
			lastHeartbeatAt: 10,
			lastCommitOrdinal: 1,
			pendingCommitCount: 0,
		});

		const acceptedCommitId = await ctx.db.insert("acceptedCommits", {
			sessionId,
			broadcastId,
			broadcastSequence: 1,
			commitOrdinal: 1,
			commitId: "protected-commit-1",
			sequence: 1,
			sourceText: "Sensitive keynote line",
			sourceLanguage: "en",
			speakerId: "speaker_0",
			entities: [
				{
					text: "Dana Kim",
					entityType: "person_name",
					startChar: 0,
					endChar: 8,
				},
			],
			translationTargets: ["ja"],
			targetCount: 1,
			completedTargetCount: 0,
			failedTargetCount: 1,
			status: "failed",
			error: "Translation failed",
		});

		const segmentId = await ctx.db.insert("segments", {
			sessionId,
			broadcastId,
			broadcastSequence: 1,
			commitOrdinal: 1,
			commitId: "protected-commit-1",
			sequence: 1,
			sourceText: "Sensitive keynote line",
			sourceLanguage: "en",
			speakerId: "speaker_0",
			entities: [
				{
					text: "Dana Kim",
					entityType: "person_name",
					startChar: 0,
					endChar: 8,
				},
			],
			status: "failed",
			translations: {},
			acceptedCommitId,
			error: "Translation failed",
		});

		await ctx.db.patch(acceptedCommitId, { segmentId });

		await ctx.db.insert("acceptedCommitTargets", {
			acceptedCommitId,
			sessionId,
			targetLanguage: "ja",
			status: "failed",
			error: "Provider rejected",
		});

		await ctx.db.insert("broadcastSpeakers", {
			sessionId,
			broadcastId,
			aliases: { speaker_1: "speaker_0" },
			names: { speaker_0: "Dana Kim" },
		});

		return { broadcastId, acceptedCommitId, segmentId };
	});
}

describe("public Convex authorization boundaries", () => {
	it("allows the first account and then locks further signups", async () => {
		const t = makeTest();
		expect(await t.query(api.users.accountState, {})).toEqual({
			hasAccount: false,
			signupAllowed: true,
		});

		await t.run(async (ctx) => {
			await ctx.db.insert("users", {
				email: "operator@echo.example",
				name: "Operator",
			});
		});

		expect(await t.query(api.users.accountState, {})).toEqual({
			hasAccount: true,
			signupAllowed: false,
		});
	});

	it("lets each signed-in account operate only its own sessions and profile", async () => {
		const t = makeTest();
		const { operator, other } = await seedOperators(t);

		expect(await t.query(api.users.me, {})).toBeNull();
		expect(await operator.query(api.users.me, {})).toEqual({
			email: "operator@echo.example",
		});
		expect(await other.query(api.users.me, {})).toEqual({
			email: "other@echo.example",
		});
		expect(await operator.query(api.users.isOperator, {})).toBe(true);
		expect(await other.query(api.users.isOperator, {})).toBe(true);
		expect(await other.query(api.sessions.listMine, {})).toEqual([]);
		expect(
			await t.query(api.sessions.getMineBySlug, { slug: "protected-session" }),
		).toBeNull();
		expect(
			await other.query(api.sessions.getMineBySlug, {
				slug: "protected-session",
			}),
		).toBeNull();
	});

	it("rejects unauthenticated callers across all operator endpoints", async () => {
		const t = makeTest();
		const { sessionId } = await seedOperators(t);

		const { broadcastId, acceptedCommitId } = await seedBroadcastAndCommit(
			t,
			sessionId,
		);

		const deletedCommitId = await t.run(async (ctx) => {
			const id = await ctx.db.insert("acceptedCommits", {
				sessionId,
				broadcastId,
				broadcastSequence: 1,
				commitOrdinal: 2,
				commitId: "ephemeral-commit",
				sequence: 2,
				sourceText: "Gone",
				sourceLanguage: "en",
				translationTargets: [],
				targetCount: 0,
				completedTargetCount: 0,
				failedTargetCount: 0,
				status: "translated",
			});

			await ctx.db.delete(id);

			return id;
		});

		const notAuthenticated = {
			data: { code: "not_authenticated", message: "Not authenticated" },
		};

		await expect(
			t.mutation(api.sessions.create, {
				title: "Unauth event",
				audienceLanguages: ["en"],
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.sessions.updateTitle, { sessionId, title: "X" }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.sessions.updateDescription, {
				sessionId,
				description: "X",
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.sessions.updateLanguages, {
				sessionId,
				audienceLanguages: ["en"],
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.sessions.updateTranslationMappings, {
				sessionId,
				translationMappings: [],
				expectedRevisionId: null,
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.sessions.updateSpeechConfig, {
				sessionId,
				speechConfig: DEFAULT_SPEECH_CONFIG,
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.query(api.sessions.getKeytermLibrary, { sessionId }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.sessions.updateKeytermLibrary, {
				sessionId,
				termsText: "Echo",
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.sessions.deleteSession, { sessionId }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.broadcasts.start, { sessionId }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.broadcasts.heartbeat, { broadcastId }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.broadcasts.stop, { broadcastId }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.broadcasts.resume, { broadcastId }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.broadcasts.abandon, { broadcastId }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.broadcasts.syncSpeakers, {
				broadcastId,
				aliases: {},
				names: {},
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.captions.acceptCommit, {
				sessionId,
				broadcastId,
				commitOrdinal: 2,
				commitId: "unauth-commit",
				sourceText: "Hello",
				sourceLanguage: "en",
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.captions.attachCommitMetadata, {
				sessionId,
				commitId: "protected-commit-1",
				speakerId: "speaker_9",
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.captions.retryCommit, { acceptedCommitId }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.mutation(api.captions.retryCommit, {
				acceptedCommitId: deletedCommitId,
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.query(api.captions.listOperatorCommits, {
				sessionId,
				paginationOpts: { numItems: 10, cursor: null },
			}),
		).rejects.toMatchObject(notAuthenticated);

		await expect(
			t.query(api.segments.transcriptText, { sessionId }),
		).rejects.toMatchObject(notAuthenticated);

		await expect(t.action(api.scribe.getScribeToken, {})).rejects.toMatchObject(
			notAuthenticated,
		);
	});

	it("blocks cross-operator access across every session, broadcast, caption, and transcript endpoint", async () => {
		const t = makeTest();
		const { other, sessionId } = await seedOperators(t);

		const { broadcastId, acceptedCommitId } = await seedBroadcastAndCommit(
			t,
			sessionId,
		);

		const unauthorized = {
			data: { code: "unauthorized", message: "Unauthorized" },
		};

		await expect(
			other.mutation(api.sessions.updateTitle, {
				sessionId,
				title: "Attacker title",
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.sessions.updateDescription, {
				sessionId,
				description: "Attacker description",
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.sessions.updateLanguages, {
				sessionId,
				audienceLanguages: ["en"],
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.sessions.updateTranslationMappings, {
				sessionId,
				translationMappings: [],
				expectedRevisionId: null,
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.sessions.updateSpeechConfig, {
				sessionId,
				speechConfig: DEFAULT_SPEECH_CONFIG,
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.query(api.sessions.getKeytermLibrary, { sessionId }),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.sessions.updateKeytermLibrary, {
				sessionId,
				termsText: "Injected term",
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.sessions.deleteSession, { sessionId }),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.broadcasts.start, { sessionId }),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.broadcasts.heartbeat, { broadcastId }),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.broadcasts.stop, { broadcastId }),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.broadcasts.resume, { broadcastId }),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.broadcasts.abandon, { broadcastId }),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.broadcasts.syncSpeakers, {
				broadcastId,
				aliases: { speaker_0: "speaker_9" },
				names: { speaker_9: "Attacker" },
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.captions.acceptCommit, {
				sessionId,
				broadcastId,
				commitOrdinal: 2,
				commitId: "cross-operator-commit",
				sourceText: "Injected caption",
				sourceLanguage: "en",
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.captions.attachCommitMetadata, {
				sessionId,
				commitId: "protected-commit-1",
				speakerId: "speaker_9",
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.mutation(api.captions.retryCommit, { acceptedCommitId }),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.query(api.captions.listOperatorCommits, {
				sessionId,
				paginationOpts: { numItems: 10, cursor: null },
			}),
		).rejects.toMatchObject(unauthorized);

		await expect(
			other.query(api.segments.transcriptText, { sessionId }),
		).rejects.toMatchObject(unauthorized);

		expect(
			await t.run(
				async (ctx) => (await ctx.db.get("sessions", sessionId))?.title,
			),
		).toBe("Protected session");
	});

	it("isolates commitId namespaces across operators", async () => {
		const t = makeTest();
		const { other, otherUserId, sessionId } = await seedOperators(t);
		await seedBroadcastAndCommit(t, sessionId);

		const otherSessionId = await t.run(async (ctx) => {
			return await ctx.db.insert("sessions", {
				title: "Other operator session",
				slug: "other-session",
				ownerId: otherUserId,
				audienceLanguages: ["en"],
				lastCommitSequence: 0,
				lastBroadcastSequence: 0,
			});
		});

		const otherBroadcast = await other.mutation(api.broadcasts.start, {
			sessionId: otherSessionId,
		});

		const accepted = await other.mutation(api.captions.acceptCommit, {
			sessionId: otherSessionId,
			broadcastId: otherBroadcast.broadcastId,
			commitOrdinal: 1,
			commitId: "protected-commit-1",
			sourceText: "Independent operator caption",
			sourceLanguage: "en",
		});

		expect(accepted).toMatchObject({
			commitId: "protected-commit-1",
			status: "translated",
		});
	});

	it("rejects speaker writes to a session pending deletion", async () => {
		const t = makeTest();
		const { operator, sessionId } = await seedOperators(t);
		const { broadcastId } = await seedBroadcastAndCommit(t, sessionId);

		await t.run((ctx) =>
			ctx.db.patch(sessionId, { deletionRequestedAt: Date.now() }),
		);

		await expect(
			operator.mutation(api.broadcasts.syncSpeakers, {
				broadcastId,
				aliases: {},
				names: { speaker_0: "Stale" },
			}),
		).rejects.toMatchObject({
			data: { code: "session_deleting" },
		});
	});

	it("limits public viewer endpoints to viewer-safe fields and hides deleting sessions", async () => {
		const t = makeTest();
		const { sessionId } = await seedOperators(t);
		const { broadcastId } = await seedBroadcastAndCommit(t, sessionId);

		await t.run(async (ctx) => {
			await ctx.db.patch(sessionId, { speechConfig: DEFAULT_SPEECH_CONFIG });
		});

		const publicSession = await t.query(api.sessions.getBySlug, {
			slug: "protected-session",
		});

		expect(publicSession).toMatchObject({
			_id: sessionId,
			title: "Protected session",
			slug: "protected-session",
			isLive: true,
		});
		expect(publicSession).not.toHaveProperty("ownerId");
		expect(publicSession).not.toHaveProperty("speechConfig");
		expect(publicSession).not.toHaveProperty("translationMappings");
		expect(publicSession).not.toHaveProperty("keytermLibraryCount");

		const publicSegments = await t.query(api.segments.listBySession, {
			sessionId,
			paginationOpts: { numItems: 10, cursor: null },
		});

		expect(publicSegments.page).toHaveLength(1);
		expect(publicSegments.page[0]).not.toHaveProperty("entities");
		expect(publicSegments.page[0]).not.toHaveProperty("acceptedCommitId");

		const publicSpeakers = await t.query(api.broadcasts.listSpeakersBySession, {
			sessionId,
		});

		expect(publicSpeakers[broadcastId]).toEqual({
			aliases: { speaker_1: "speaker_0" },
			names: { speaker_0: "Dana Kim" },
		});

		await t.run((ctx) => ctx.db.patch(broadcastId, { status: "lost" }));

		const lostProjection = await t.query(api.sessions.getBySlug, {
			slug: "protected-session",
		});

		expect(lostProjection).toMatchObject({
			isLive: false,
			activeBroadcast: null,
		});

		await t.run((ctx) =>
			ctx.db.patch(sessionId, { deletionRequestedAt: Date.now() }),
		);

		expect(
			await t.query(api.sessions.getBySlug, { slug: "protected-session" }),
		).toBeNull();
		expect(
			await t.query(api.segments.listBySession, {
				sessionId,
				paginationOpts: { numItems: 10, cursor: null },
			}),
		).toMatchObject({ page: [], isDone: true });
		expect(
			await t.query(api.broadcasts.listSpeakersBySession, { sessionId }),
		).toEqual({});
	});

	it("translates Scribe provider errors at the public edge for authenticated operators", async () => {
		const t = makeTest();
		const { operator } = await seedOperators(t);

		await expect(
			operator.action(api.scribe.getScribeToken, {}),
		).rejects.toMatchObject({
			data: {
				code: "scribe_configuration_error",
				message: "ELEVENLABS_API_KEY is not configured",
			},
		});
	});

	it("denies a missing or deleted identity", async () => {
		const t = makeTest();
		const { operatorId, operator } = await seedOperators(t);

		expect(await t.query(api.users.isOperator, {})).toBe(false);
		await t.run((ctx) => ctx.db.delete(operatorId));
		expect(await operator.query(api.users.isOperator, {})).toBe(false);
		expect(await operator.query(api.users.me, {})).toBeNull();
		expect(await operator.query(api.sessions.listMine, {})).toBeNull();
	});
});
