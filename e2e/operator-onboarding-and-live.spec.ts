import {
	createEventAndEnterBroadcast,
	expect,
	signUpFirstOperator,
	test,
} from "./fixtures";

test.describe("Operator onboarding, auth boundaries, and live broadcast", () => {
	test("enforces auth redirect, first-account signup gate, and password verification", async ({
		backend,
		allowConsoleErrorPattern,
		openOperatorSurface,
	}) => {
		const { page } = await openOperatorSurface();

		// Unauthenticated navigation to protected routes redirects to /login with return target.
		await page.goto("/broadcast/protected-talk");
		await expect(page).toHaveURL(/\/login\?redirect=/);
		await expect(page.getByText("Operator setup")).toBeVisible();

		// Unauthenticated action call to Scribe token endpoint is rejected per SECURITY.md.
		const unauthTokenResult = await backend.callPublicAction(
			"scribe:getScribeToken",
			{},
		);

		expect(unauthTokenResult.status).toBe("error");
		expect(unauthTokenResult.errorData?.code).toBe("not_authenticated");

		// First operator account creation succeeds and lands on the protected route or dashboard.
		await page.getByLabel("Email").fill("host@echo.example");

		await page
			.getByLabel("Password", { exact: true })
			.fill("host-password-123");

		await page.getByRole("button", { name: "Create account" }).click();
		await expect(page).toHaveURL(/\/broadcast\/protected-talk$/);

		// Navigate to dashboard and sign out.
		await page.goto("/");
		await expect(page.getByRole("button", { name: "New event" })).toBeVisible();

		// Signup gate is now locked after the first account is created.
		const accountState = await backend.callPublicQuery(
			"users:accountState",
			{},
		);

		expect(accountState.status).toBe("success");
		expect(accountState.value).toEqual({
			hasAccount: true,
			signupAllowed: false,
		});

		await page.getByRole("button", { name: "Account" }).click();
		await page.getByRole("menuitem", { name: "Sign out" }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByText("Operator access")).toBeVisible();
		await expect(page.getByRole("button", { name: /Create one/i })).toHaveCount(
			0,
		);

		// Invalid password displays error without signing in (Convex client logs rejected action).
		allowConsoleErrorPattern(/\[CONVEX A\(auth:signIn\)\] Invalid credentials/);
		await page.getByLabel("Email").fill("host@echo.example");
		await page.getByLabel("Password", { exact: true }).fill("wrong-password-1");
		await page.getByRole("button", { name: "Sign in" }).click();
		await expect(
			page.getByText("That email or password wasn’t recognized."),
		).toBeVisible();

		// Valid sign-in restores dashboard access.
		await page
			.getByLabel("Password", { exact: true })
			.fill("host-password-123");
		await page.getByRole("button", { name: "Sign in" }).click();
		await expect(page).toHaveURL(/\/$/);
		await expect(page.getByRole("button", { name: "New event" })).toBeVisible();
	});

	test("creates an event, goes live with deterministic Scribe stream, and seals cleanly", async ({
		backend,
		scribe,
		openOperatorSurface,
	}) => {
		const { page } = await openOperatorSurface();

		await signUpFirstOperator(page);

		const slug = await createEventAndEnterBroadcast(page, {
			title: "Opening Keynote",
			description: "Live multilingual talk",
			additionalLanguages: ["Japanese", "Chinese"],
		});

		const goLiveButton = page.getByRole("button", { name: /Go live/i });
		await expect(goLiveButton).toBeEnabled();
		await goLiveButton.click();
		await scribe.waitForConnection();

		const controls = page.getByRole("complementary", {
			name: "Broadcast controls",
		});

		const captionsRegion = page.locator('section[aria-label="Live captions"]');

		// Broadcast status LCD transitions to LIVE and microphone locks while live.
		await expect(controls.getByText("BROADCAST // ON AIR")).toBeVisible();
		await expect(controls.getByText("locked while live")).toBeVisible();

		// Partial transcript renders on operator surface before commit.
		scribe.emitPartial("Welcome everyone to");
		await expect(captionsRegion.getByText("Welcome everyone to")).toBeVisible();

		// Committed utterance becomes a stored translated Segment.
		scribe.emitCommit("Welcome everyone to Echo Captions.", "en");
		await expect(
			captionsRegion.getByText("Welcome everyone to Echo Captions.", {
				exact: true,
			}),
		).toBeVisible();

		// Stop broadcast via confirmation dialog and verify clean seal.
		await controls.getByRole("button", { name: /Stop broadcast/i }).click();
		await expect(page.getByText("Stop broadcasting?")).toBeVisible();
		await page.getByRole("button", { name: "Stop", exact: true }).click();
		await expect(controls.getByText("BROADCAST // STANDBY")).toBeVisible();

		const state = await backend.inspect();
		const session = state.sessions.find((item) => item.slug === slug);
		expect(session).toBeDefined();
		expect(state.broadcasts).toHaveLength(1);
		expect(state.broadcasts[0]?.status).toBe("sealed");
		expect(state.broadcasts[0]?.finalCommitOrdinal).toBe(1);
		expect(state.broadcasts[0]?.pendingCommitCount).toBe(0);
		expect(state.segments).toHaveLength(1);
		expect(state.segments[0]?.translations.ja).toBe(
			"[JA] Welcome everyone to Echo Captions.",
		);
		expect(state.segments[0]?.translations.zh).toBe(
			"[ZH] Welcome everyone to Echo Captions.",
		);
	});
});
