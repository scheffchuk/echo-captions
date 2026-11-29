import { Workpool } from "@convex-dev/workpool";
import { normalizeLanguageCode } from "../../shared/languages";
import type { TranslationMapping } from "../../shared/translationMappings";
import { components, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

// Separate pools keep explicit retries from occupying live-caption slots.
const pools = {
	live: new Workpool(components.captionWorkpool, { maxParallelism: 10 }),
	retry: new Workpool(components.captionRetryWorkpool, { maxParallelism: 2 }),
};

export type EnqueueCaptionTarget = {
	targetId: Id<"acceptedCommitTargets">;
	targetLanguage: string;
};

export type CaptionTranslationSnapshot = {
	sourceText: string;
	sourceLanguage: string;
	mappings: readonly TranslationMapping[] | null;
};

export async function enqueueCaptionTargets(
	ctx: MutationCtx,
	pool: keyof typeof pools,
	acceptedCommitId: Id<"acceptedCommits">,
	targets: readonly EnqueueCaptionTarget[],
	snapshot?: CaptionTranslationSnapshot,
) {
	const mappingsByLanguage = new Map<string, TranslationMapping[]>();

	if (snapshot?.mappings) {
		for (const mapping of snapshot.mappings) {
			const code = normalizeLanguageCode(mapping.targetLanguage);
			const bucket = mappingsByLanguage.get(code);

			if (bucket) {
				bucket.push(mapping);
			} else {
				mappingsByLanguage.set(code, [mapping]);
			}
		}
	}

	const workIds = await pools[pool].enqueueActionBatch(
		ctx,
		internal.captions.translateTarget,
		targets.map(({ targetId, targetLanguage }) =>
			snapshot && snapshot.mappings !== null
				? {
						targetId,
						targetLanguage,
						sourceText: snapshot.sourceText,
						sourceLanguage: snapshot.sourceLanguage,
						mappings:
							mappingsByLanguage.get(normalizeLanguageCode(targetLanguage)) ??
							[],
					}
				: { targetId },
		),
		{
			onComplete: internal.captions.targetCompleted,
			context: { acceptedCommitId },
		},
	);

	const patches: Promise<void>[] = [];

	for (const [index, { targetId }] of targets.entries()) {
		const workId = workIds[index];

		if (workId) {
			patches.push(ctx.db.patch(targetId, { workId }));
		}
	}

	await Promise.all(patches);
}
