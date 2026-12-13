/// <reference types="vite/client" />
// @vitest-environment edge-runtime

import { register as registerWorkpool } from "@convex-dev/workpool/test";
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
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

type ScribeV3Test = ReturnType<typeof makeTest>;

function identityFor(userId: Id<"users">) {
	return {
		issuer: "https://auth.example",
		subject: `${userId}|authSessions:scribe-v3-test`,
		tokenIdentifier: `https://auth.example|${userId}|authSessions:scribe-v3-test`,
	};
}

async function seedOperator(t: ScribeV3Test) {
	const operatorId = await t.run(async (ctx) => {
		return await ctx.db.insert("users", {
			email: "operator@echo.example",
			name: "Operator",
		});
	});

	return t.withIdentity(identityFor(operatorId));
}

afterEach(() => {
	vi.useRealTimers();
});

describe("Scribe v3 Live backend support", () => {
	it("saves normalized speech config and keyterm library and cleans them up on session delete", async () => {
		vi.useFakeTimers();
		const t = makeTest();
		const operator = await seedOperator(t);

		const created = await operator.mutation(api.sessions.create, {
			title: "Keynote",
			audienceLanguages: ["en", "ja"],
		});

		const session = await operator.query(api.sessions.getMineBySlug, {
			slug: created.slug,
		});

		if (!session) throw new Error("Expected created session");

		const savedConfig = await operator.mutation(
			api.sessions.updateSpeechConfig,
			{
				sessionId: session._id,
				speechConfig: {
					...DEFAULT_SPEECH_CONFIG,
					filterBackgroundAudio: true,
					diarize: true,
					inferSpeakerNames: true,
				},
			},
		);

		expect(savedConfig.filterBackgroundAudio).toBe(true);
		expect(savedConfig.diarize).toBe(false);
		expect(savedConfig.inferSpeakerNames).toBe(false);

		const libSaved = await operator.mutation(
			api.sessions.updateKeytermLibrary,
			{
				sessionId: session._id,
				termsText: "ElevenLabs\nScribe v3\nelevenlabs\n\nConvex",
			},
		);

		expect(libSaved.termCount).toBe(3);

		const lib = await operator.query(api.sessions.getKeytermLibrary, {
			sessionId: session._id,
		});

		expect(lib).toEqual({
			termsText: "ElevenLabs\nScribe v3\nConvex",
			termCount: 3,
		});

		const refreshed = await operator.query(api.sessions.getMineBySlug, {
			slug: created.slug,
		});

		expect(refreshed?.keytermLibraryCount).toBe(3);
		expect(refreshed?.speechConfig?.filterBackgroundAudio).toBe(true);

		await operator.mutation(api.sessions.deleteSession, {
			sessionId: session._id,
		});
		await t.finishAllScheduledFunctions(() => vi.runAllTimers());

		const remainingLibraries = await t.run((ctx) =>
			ctx.db.query("sessionKeytermLibraries").collect(),
		);

		expect(remainingLibraries).toHaveLength(0);
	});

	it("attaches delayed diarization & entity metadata, syncs merged speaker names, and formats transcript export", async () => {
		vi.useFakeTimers();
		const t = makeTest();
		const operator = await seedOperator(t);

		const created = await operator.mutation(api.sessions.create, {
			title: "Panel discussion",
			audienceLanguages: ["en"],
		});

		const session = await operator.query(api.sessions.getMineBySlug, {
			slug: created.slug,
		});

		if (!session) throw new Error("Expected created session");

		const started = await operator.mutation(api.broadcasts.start, {
			sessionId: session._id,
		});

		// Zero audience translation targets -> publishes segment immediately inside acceptCommit.
		await operator.mutation(api.captions.acceptCommit, {
			sessionId: session._id,
			broadcastId: started.broadcastId,
			commitOrdinal: 1,
			commitId: "commit-1",
			sourceText: "Hello, I'm Dana Kim.",
			sourceLanguage: "en",
		});

		// Delayed diarized_transcript + entity detection metadata arrives after commit published.
		await operator.mutation(api.captions.attachCommitMetadata, {
			sessionId: session._id,
			commitId: "commit-1",
			speakerId: "speaker_1",
			entities: [
				{
					text: "Dana Kim",
					entityType: "person_name",
					startChar: 11,
					endChar: 19,
				},
			],
		});

		// Sync speakers_merged (speaker_1 -> speaker_0) + inferred speaker name.
		await operator.mutation(api.broadcasts.syncSpeakers, {
			broadcastId: started.broadcastId,
			aliases: { speaker_1: "speaker_0" },
			names: { speaker_0: "Dana Kim" },
		});

		const publicSegments = await t.query(api.segments.listBySession, {
			sessionId: session._id,
			paginationOpts: { numItems: 10, cursor: null },
		});

		expect(publicSegments.page[0]).toMatchObject({
			broadcastId: started.broadcastId,
			speakerId: "speaker_1",
			sourceText: "Hello, I'm Dana Kim.",
		});

		const speakers = await t.query(api.broadcasts.listSpeakersBySession, {
			sessionId: session._id,
		});

		expect(speakers[started.broadcastId]).toEqual({
			aliases: { speaker_1: "speaker_0" },
			names: { speaker_0: "Dana Kim" },
		});

		const operatorCommits = await operator.query(
			api.captions.listOperatorCommits,
			{
				sessionId: session._id,
				paginationOpts: { numItems: 10, cursor: null },
			},
		);

		expect(operatorCommits.page[0]).toMatchObject({
			speakerId: "speaker_1",
			entities: [
				{
					text: "Dana Kim",
					entityType: "person_name",
					startChar: 11,
					endChar: 19,
				},
			],
		});

		const exported = await operator.query(api.segments.transcriptText, {
			sessionId: session._id,
		});

		expect(exported).toBe("Dana Kim: Hello, I'm Dana Kim.");

		await operator.mutation(api.broadcasts.stop, {
			broadcastId: started.broadcastId,
		});
		await operator.mutation(api.sessions.deleteSession, {
			sessionId: session._id,
		});
		await t.finishAllScheduledFunctions(() => vi.runAllTimers());

		const remainingSpeakers = await t.run((ctx) =>
			ctx.db.query("broadcastSpeakers").collect(),
		);

		expect(remainingSpeakers).toHaveLength(0);
	});

	it("creates sessions from caption languages alone and detects spoken language per commit", async () => {
		const t = makeTest();
		const operator = await seedOperator(t);

		const created = await operator.mutation(api.sessions.create, {
			title: "Multilingual keynote",
			audienceLanguages: ["en", "ja"],
		});

		const session = await operator.query(api.sessions.getMineBySlug, {
			slug: created.slug,
		});

		if (!session) throw new Error("Expected created session");

		expect(session.audienceLanguages).toEqual(["en", "ja"]);

		const started = await operator.mutation(api.broadcasts.start, {
			sessionId: session._id,
		});

		const accepted = await operator.mutation(api.captions.acceptCommit, {
			sessionId: session._id,
			broadcastId: started.broadcastId,
			commitOrdinal: 1,
			commitId: "ja-commit",
			sourceText: "こんにちは皆さん。",
			sourceLanguage: "jpn",
		});

		const commits = await operator.query(api.captions.listOperatorCommits, {
			sessionId: session._id,
			paginationOpts: { numItems: 5, cursor: null },
		});

		expect(accepted.targetCount).toBe(1);
		expect(commits.page[0]).toMatchObject({
			sourceLanguage: "ja",
			translationTargets: ["en"],
		});
	});
});
