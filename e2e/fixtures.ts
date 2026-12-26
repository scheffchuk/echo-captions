import {
	type Browser,
	type BrowserContext,
	test as base,
	expect,
	type Page,
} from "@playwright/test";
import { E2EBackendControl } from "./harness/backend-control";
import { MockScribeController } from "./harness/scribe-controller";

export type CapturedPageError = {
	surface: string;
	kind: "console" | "pageerror";
	message: string;
};

type E2EFixtures = {
	backend: E2EBackendControl;
	scribe: MockScribeController;
	pageErrors: CapturedPageError[];
	allowConsoleErrorPattern: (pattern: RegExp) => void;
	openOperatorSurface: (options?: {
		viewport?: { width: number; height: number };
		reducedMotion?: "reduce" | "no-preference";
	}) => Promise<{ context: BrowserContext; page: Page }>;
	openViewerSurface: (options?: {
		viewport?: { width: number; height: number };
		reducedMotion?: "reduce" | "no-preference";
	}) => Promise<{ context: BrowserContext; page: Page }>;
};

async function stubExternalAssets(context: BrowserContext): Promise<void> {
	// Keep E2E offline-deterministic without modifying app source.
	await context.route(/^https:\/\/fonts\.googleapis\.com\/.*/, (route) =>
		route.fulfill({
			status: 200,
			contentType: "text/css",
			body: "",
		}),
	);

	await context.route(/^https:\/\/fonts\.gstatic\.com\/.*/, (route) =>
		route.fulfill({
			status: 200,
			contentType: "font/woff2",
			body: "",
		}),
	);

	await context.route(/\/_vercel\/insights\/.*/, (route) =>
		route.fulfill({
			status: 200,
			contentType: "application/javascript",
			body: "",
		}),
	);
}

function attachErrorListeners(
	page: Page,
	surface: string,
	sink: CapturedPageError[],
) {
	page.on("pageerror", (error) => {
		sink.push({
			surface,
			kind: "pageerror",
			message: error.message,
		});
	});

	page.on("console", (message) => {
		if (message.type() === "error") {
			sink.push({
				surface,
				kind: "console",
				message: message.text(),
			});
		}
	});
}

async function createSurfaceContext(
	browser: Browser,
	options?: {
		permissions?: string[];
		viewport?: { width: number; height: number };
		reducedMotion?: "reduce" | "no-preference";
	},
): Promise<BrowserContext> {
	const context = await browser.newContext({
		permissions: options?.permissions,
		viewport: options?.viewport ?? { width: 1280, height: 800 },
		reducedMotion: options?.reducedMotion ?? "no-preference",
	});

	await stubExternalAssets(context);

	return context;
}

export const test = base.extend<E2EFixtures>({
	backend: [
		async ({ baseURL: _baseURL }, use) => {
			const backend = new E2EBackendControl();
			await backend.reset();
			await use(backend);
		},
		{ auto: true },
	],

	scribe: async ({ baseURL: _baseURL }, use) => {
		await use(new MockScribeController());
	},

	pageErrors: async ({ baseURL: _baseURL }, use) => {
		const errors: CapturedPageError[] = [];
		await use(errors);
	},

	allowConsoleErrorPattern: async ({ pageErrors }, use) => {
		const allowedPatterns: RegExp[] = [];

		await use((pattern: RegExp) => {
			allowedPatterns.push(pattern);
		});

		const unexpected = pageErrors.filter(
			(entry) =>
				!allowedPatterns.some((pattern) => pattern.test(entry.message)),
		);

		expect(
			unexpected,
			`Unexpected console/page errors:\n${JSON.stringify(unexpected, null, 2)}`,
		).toEqual([]);
	},

	openOperatorSurface: async (
		{ browser, scribe, pageErrors, allowConsoleErrorPattern: _guard },
		use,
	) => {
		const contexts: BrowserContext[] = [];

		await use(async (options) => {
			const context = await createSurfaceContext(browser, {
				permissions: ["microphone"],
				viewport: options?.viewport ?? { width: 1280, height: 840 },
				reducedMotion: options?.reducedMotion,
			});

			contexts.push(context);
			const page = await context.newPage();
			attachErrorListeners(page, "operator", pageErrors);
			await scribe.attach(page);

			return { context, page };
		});

		for (const context of contexts) {
			await context.close();
		}
	},

	openViewerSurface: async (
		{ browser, pageErrors, allowConsoleErrorPattern: _guard },
		use,
	) => {
		const contexts: BrowserContext[] = [];

		await use(async (options) => {
			// Isolated unauthenticated context — zero shared tokens or storage with operator.
			const context = await createSurfaceContext(browser, {
				viewport: options?.viewport ?? { width: 390, height: 844 },
				reducedMotion: options?.reducedMotion,
			});

			contexts.push(context);
			const page = await context.newPage();
			attachErrorListeners(page, "viewer", pageErrors);

			return { context, page };
		});

		for (const context of contexts) {
			await context.close();
		}
	},
});

export { expect };

export async function signUpFirstOperator(
	page: Page,
	credentials: { email: string; password: string } = {
		email: "operator@echo.example",
		password: "super-secure-password",
	},
): Promise<void> {
	await page.goto("/login");
	await expect(page.getByText("Operator setup")).toBeVisible();
	await page.getByLabel("Email").fill(credentials.email);
	await page.getByLabel("Password", { exact: true }).fill(credentials.password);
	await page.getByRole("button", { name: "Create account" }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole("button", { name: "New event" })).toBeVisible();
}

export async function createEventAndEnterBroadcast(
	page: Page,
	options: {
		title: string;
		description?: string;
		additionalLanguages?: readonly string[];
	},
): Promise<string> {
	await page.getByRole("button", { name: "New event" }).click();
	await expect(
		page.getByRole("heading", { name: "Event details" }),
	).toBeVisible();

	await page.getByLabel("Event Name").fill(options.title);

	if (options.description) {
		await page.getByLabel("Event Description").fill(options.description);
	}

	await page.getByRole("button", { name: "Next" }).click();
	await expect(page.getByRole("heading", { name: "Languages" })).toBeVisible();

	for (const langName of options.additionalLanguages ?? []) {
		await page.getByRole("button", { name: langName }).click();
	}

	await page.getByRole("button", { name: "Create event" }).click();

	// Share audience dialog appears after creation with a Continue button to /broadcast/$slug.
	const continueButton = page.getByRole("button", {
		name: "Go to broadcast",
	});

	await expect(continueButton).toBeVisible();
	await continueButton.click();
	await expect(page).toHaveURL(/\/broadcast\/[^/]+$/);

	const match = /\/broadcast\/([^/?#]+)/.exec(page.url());

	if (!match?.[1]) {
		throw new Error(`Could not extract session slug from ${page.url()}`);
	}

	return match[1];
}

export async function selectWaitingViewerLanguage(
	page: Page,
	nativeLabel: string,
): Promise<void> {
	const button = page.locator("[data-viewer-lang-btn]", {
		hasText: nativeLabel,
	});

	await expect(button).toBeVisible();

	// SSR renders the waiting stage immediately; retry click until hydrated state reflects selection.
	await expect(async () => {
		if ((await button.getAttribute("aria-pressed")) !== "true") {
			await button.click();
		}

		await expect(button).toHaveAttribute("aria-pressed", "true", {
			timeout: 300,
		});
	}).toPass({ timeout: 10_000 });
}

export async function openViewerSettingsSheet(page: Page) {
	const trigger = page.getByRole("button", { name: /Caption settings/i });
	const sheet = page.locator("[data-viewer-sheet]");
	await expect(trigger).toBeVisible();

	// SSR renders the bottom key immediately; retry click until hydrated state opens the drawer.
	await expect(async () => {
		if (!(await sheet.isVisible())) {
			await trigger.click();
		}

		await expect(sheet).toBeVisible({ timeout: 300 });
	}).toPass({ timeout: 10_000 });

	return sheet;
}
