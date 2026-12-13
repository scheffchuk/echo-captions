import type { ComponentProps } from "react";
import { CaptionFeed } from "@/components/caption-feed";
import { Button } from "@/components/ui/button";
import type { useSessionOperatorCommits } from "@/hooks/use-session-operator-commits";

export function OperatorCaptionFeed({
	operator,
	...props
}: Omit<ComponentProps<typeof CaptionFeed>, "renderItemActions"> & {
	operator: ReturnType<typeof useSessionOperatorCommits>;
}) {
	const commitsById = new Map(
		operator.commits.map((commit) => [commit.commitId, commit] as const),
	);

	return (
		<CaptionFeed
			{...props}
			onLoadOlder={operator.loadOlder}
			canLoadOlder={operator.canLoadOlder}
			loadingMore={operator.loadingOlder}
			renderItemActions={(commitId) => {
				const commit = commitsById.get(commitId);

				if (!commit) return null;
				const retrying = operator.isRetrying(commitId);
				const showRetry = retrying || commit.status === "failed";
				const entities = commit.entities ?? [];

				if (!showRetry && entities.length === 0) return null;

				return (
					<div className="mt-1 flex flex-wrap items-center gap-1.5">
						{entities.map((entity) => (
							<span
								key={`${entity.entityType}-${entity.startChar}-${entity.endChar}`}
								data-caption-entity={entity.entityType}
								className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
							>
								{entity.entityType}: {entity.text}
							</span>
						))}
						{showRetry ? (
							<Button
								type="button"
								tone="ghost"
								size="sm"
								disabled={retrying}
								aria-label="Retry caption"
								onClick={() => {
									void operator.retry(commitId);
								}}
							>
								{retrying ? "Retrying…" : "Retry"}
							</Button>
						) : null}
					</div>
				);
			}}
		/>
	);
}
