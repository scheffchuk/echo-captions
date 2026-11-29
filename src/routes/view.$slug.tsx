import { createFileRoute } from "@tanstack/react-router";
import { PageLoading } from "@/components/loading-states";
import {
	type PublicSessionView,
	ViewerInterface,
} from "@/components/viewer-interface";
import { api } from "@/convex/_generated/api";
import type { PublicSessionSegment } from "@/hooks/use-session-caption-feed";
import { getConvexUrl } from "../lib/env";

const SSR_LOAD_TIMEOUT_MS = 1_500;

type ViewerLoaderData = {
	session: PublicSessionView | null;
	segments: readonly PublicSessionSegment[] | undefined;
};

async function loadViewerOnServer(
	slug: string,
): Promise<ViewerLoaderData | undefined> {
	if (typeof window !== "undefined") return undefined;

	let timeoutId: ReturnType<typeof setTimeout> | undefined;

	try {
		const { ConvexHttpClient } = await import("convex/browser");
		const client = new ConvexHttpClient(getConvexUrl());

		const fetchInitial = async (): Promise<ViewerLoaderData> => {
			const session = await client.query(api.sessions.getBySlug, { slug });

			if (!session) {
				return { session: null, segments: undefined };
			}

			const page = await client.query(api.segments.listBySession, {
				sessionId: session._id,
				paginationOpts: { numItems: 100, cursor: null },
			});

			return { session, segments: page.page };
		};

		const timeout = new Promise<undefined>((resolve) => {
			timeoutId = setTimeout(() => resolve(undefined), SSR_LOAD_TIMEOUT_MS);
		});

		return await Promise.race([fetchInitial(), timeout]);
	} catch {
		return undefined;
	} finally {
		if (timeoutId !== undefined) clearTimeout(timeoutId);
	}
}

export const Route = createFileRoute("/view/$slug")({
	loader: ({ params }) => loadViewerOnServer(params.slug),
	component: ViewerPage,
	pendingComponent: () => <PageLoading message="Loading session…" />,
});

function ViewerPage() {
	const { slug } = Route.useParams();
	const initialData = Route.useLoaderData();

	return (
		<ViewerInterface
			slug={slug}
			initialSession={initialData?.session}
			initialSegments={initialData?.segments}
		/>
	);
}
