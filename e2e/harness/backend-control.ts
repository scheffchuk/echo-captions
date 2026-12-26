import type { TranslationMapping } from "../../shared/translationMappings";
import type { TranslationMode } from "./mock-convex-state";

export const MOCK_CONVEX_PORT = Number(process.env.E2E_CONVEX_PORT ?? "4177");

export const MOCK_CONVEX_URL = `http://127.0.0.1:${MOCK_CONVEX_PORT}`;

export type InspectedBroadcast = {
	_id: string;
	sessionId: string;
	sequence: number;
	status: "active" | "lost" | "stopping" | "sealed";
	startedAt: number;
	lastHeartbeatAt: number;
	lastCommitOrdinal: number;
	pendingCommitCount: number;
	finalCommitOrdinal?: number;
	sealedAt?: number;
};

export type InspectedAcceptedCommit = {
	_id: string;
	sessionId: string;
	broadcastId: string;
	broadcastSequence: number;
	commitOrdinal: number;
	commitId: string;
	sequence: number;
	sourceText: string;
	sourceLanguage: string;
	translationMappingRevisionId?: string;
	status: "pending" | "translated" | "failed";
	segmentId?: string;
};

export type InspectedSegment = {
	_id: string;
	sessionId: string;
	broadcastId: string;
	broadcastSequence: number;
	commitOrdinal: number;
	commitId: string;
	sequence: number;
	sourceText: string;
	sourceLanguage: string;
	status: "translated" | "failed";
	translations: Record<string, string>;
};

export type InspectedMappingRevision = {
	_id: string;
	sessionId: string;
	revision: number;
	mappings: TranslationMapping[];
};

export type InspectedState = {
	users: Array<{ _id: string; email: string }>;
	sessions: Array<{
		_id: string;
		title: string;
		slug: string;
		ownerId: string;
		audienceLanguages: string[];
		translationMappingRevisionId?: string;
	}>;
	broadcasts: InspectedBroadcast[];
	acceptedCommits: InspectedAcceptedCommit[];
	segments: InspectedSegment[];
	mappingRevisions: InspectedMappingRevision[];
	heldCommitIds: string[];
	translationMode: TranslationMode;
};

async function postControl(
	path: string,
	payload: Record<string, string | boolean | TranslationMapping[]> = {},
): Promise<Response> {
	const response = await fetch(`${MOCK_CONVEX_URL}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(payload),
	});

	if (!response.ok) {
		throw new Error(
			`Mock Convex control ${path} failed with HTTP ${response.status}`,
		);
	}

	return response;
}

export class E2EBackendControl {
	async reset(options?: { allowSignup?: boolean }): Promise<void> {
		await postControl("/__e2e/reset", {
			allowSignup: options?.allowSignup === true,
		});
	}

	async markBroadcastLost(slug: string): Promise<void> {
		const response = await postControl("/__e2e/mark-broadcast-lost", { slug });
		// SAFETY: /__e2e/mark-broadcast-lost returns a JSON object with ok boolean.
		const body = (await response.json()) as { ok: boolean };

		if (!body.ok) {
			throw new Error(`No active broadcast found to mark lost for "${slug}"`);
		}
	}

	async setTranslationMode(mode: TranslationMode): Promise<void> {
		await postControl("/__e2e/set-translation-mode", { mode });
	}

	async releaseTranslations(): Promise<number> {
		const response = await postControl("/__e2e/release-translations");
		// SAFETY: /__e2e/release-translations returns { ok, released }.
		const body = (await response.json()) as { ok: boolean; released: number };

		return body.released;
	}

	async bumpGlossaryRevision(
		slug: string,
		translationMappings: TranslationMapping[],
	): Promise<string> {
		const response = await postControl("/__e2e/bump-glossary-revision", {
			slug,
			translationMappings,
		});

		// SAFETY: /__e2e/bump-glossary-revision returns { ok, revisionId }.
		const body = (await response.json()) as {
			ok: boolean;
			revisionId: string;
		};

		return body.revisionId;
	}

	async inspect(): Promise<InspectedState> {
		const response = await fetch(`${MOCK_CONVEX_URL}/__e2e/inspect`);

		if (!response.ok) {
			throw new Error(
				`Mock Convex inspect failed with HTTP ${response.status}`,
			);
		}

		// SAFETY: /__e2e/inspect returns { ok, state } matching InspectedState.
		const body = (await response.json()) as {
			ok: boolean;
			state: InspectedState;
		};

		return body.state;
	}

	async callPublicQuery(
		path: string,
		args: Record<string, string | number | boolean | null>,
	): Promise<{
		status: "success" | "error";
		value?: Record<string, string | number | boolean | null | string[]>;
		errorMessage?: string;
	}> {
		const response = await fetch(`${MOCK_CONVEX_URL}/api/query`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				path,
				format: "convex_encoded_json",
				args: [args],
			}),
		});

		// SAFETY: Convex HTTP query response schema.
		return (await response.json()) as {
			status: "success" | "error";
			value?: Record<string, string | number | boolean | null | string[]>;
			errorMessage?: string;
		};
	}

	async callPublicAction(
		path: string,
		args: Record<string, string | number | boolean | null>,
	): Promise<{
		status: "success" | "error";
		errorMessage?: string;
		errorData?: { code?: string; message?: string };
	}> {
		const response = await fetch(`${MOCK_CONVEX_URL}/api/action`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				path,
				format: "convex_encoded_json",
				args: [args],
			}),
		});

		// SAFETY: Convex HTTP action response schema.
		return (await response.json()) as {
			status: "success" | "error";
			errorMessage?: string;
			errorData?: { code?: string; message?: string };
		};
	}
}
