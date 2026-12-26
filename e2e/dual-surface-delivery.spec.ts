import {
	createEventAndEnterBroadcast,
	expect,
	selectWaitingViewerLanguage,
	signUpFirstOperator,
	test,
} from "./fixtures";

test.describe("Dual-surface Operator -> Audience Viewer real-time delivery", () => {
	test("delivers ordered translated captions across mobile and desktop viewer tabs while enforcing public trust boundaries", async ({
		backend,
		scribe,
		allowConsoleErrorPattern,
		openOperatorSurface,
		openViewerSurface,
	}) => {
		const { page: operatorPage } = await openOperatorSurface();

		await signUpFirstOperator(operatorPage);

		const slug = await createEventAndEnterBroadcast(operatorPage, {
			title: "Reliability Summit",
			additionalLanguages: ["Japanese", "Chinese"],
		});

		// Open two isolated unauthenticated audience viewers: phone (390px) and desktop display (1280px).
		const { page: mobileViewer } = await openViewerSurface({
			viewport: { width: 390, height: 844 },
		});

		const { page: desktopViewer } = await openViewerSurface({
			viewport: { width: 1280, height: 800 },
		});

		await mobileViewer.goto(`/view/${slug}`);
		await desktopViewer.goto(`/view/${slug}`);

		// Both viewers start in waiting state before operator goes live.
		await expect(mobileViewer.getByText("NOT STARTED")).toBeVisible();
		await expect(
			mobileViewer.getByText("Captions start when the speaker goes live."),
		).toBeVisible();
		await expect(desktopViewer.getByText("NOT STARTED")).toBeVisible();

		// Mobile viewer picks Japanese while waiting; desktop viewer enables side-by-side display.
		await selectWaitingViewerLanguage(mobileViewer, "日本語");

		const operatorControls = operatorPage.getByRole("complementary", {
			name: "Broadcast controls",
		});

		const operatorCaptions = operatorPage.locator(
			'section[aria-label="Live captions"]',
		);

		// Operator goes live -> both viewers transition to LIVE in real time without reloading.
		await operatorControls.getByRole("button", { name: /Go live/i }).click();
		await scribe.waitForConnection();
		await expect(
			operatorControls.getByText("BROADCAST // ON AIR"),
		).toBeVisible();

		await expect(mobileViewer.getByText(/^LIVE\b/)).toBeVisible();
		await expect(desktopViewer.getByText(/^LIVE\b/)).toBeVisible();

		// Enable side-by-side display mode on desktop viewer.
		await desktopViewer.getByRole("button", { name: /side by side/i }).click();
		await expect(
			desktopViewer.getByRole("button", { name: /side by side/i }),
		).toHaveAttribute("aria-pressed", "true");

		// Partials stay on Operator only and are never published to Audience Viewers.
		scribe.emitPartial("Interim unspoken draft line");
		await expect(
			operatorCaptions.getByText("Interim unspoken draft line"),
		).toBeVisible();
		await expect(
			mobileViewer.getByText("Interim unspoken draft line"),
		).toHaveCount(0);
		await expect(
			desktopViewer.getByText("Interim unspoken draft line"),
		).toHaveCount(0);

		// Emit 4 commits sequentially and verify exact ordering with zero drops or duplicates.
		const utterances = [
			"First utterance establishes context.",
			"Second utterance explains the architecture.",
			"Third utterance covers fault tolerance.",
			"Fourth utterance concludes the demo.",
		] as const;

		for (const utterance of utterances) {
			scribe.emitCommit(utterance, "en");
		}

		// Wait for the final commit to arrive on both viewers.
		await expect(
			mobileViewer.getByText(`[JA] ${utterances[3]}`, { exact: true }),
		).toBeVisible();
		await expect(
			desktopViewer.getByText(utterances[3], { exact: true }),
		).toBeVisible();
		await expect(
			desktopViewer.getByText(`[JA] ${utterances[3]}`, { exact: true }),
		).toBeVisible();

		// Verify exact top-to-bottom chronological ordering on mobile viewer (Japanese).
		const mobileRows = await mobileViewer
			.locator("[data-caption-id] p")
			.allTextContents();

		expect(mobileRows).toEqual(utterances.map((line) => `[JA] ${line}`));

		// Verify exact ordering in both columns on desktop side-by-side viewer.
		const desktopBays = desktopViewer.locator("[data-caption-bay]");
		await expect(desktopBays).toHaveCount(2);

		const leftColumnLines = await desktopBays
			.nth(0)
			.locator("[data-caption-id] p")
			.allTextContents();

		const rightColumnLines = await desktopBays
			.nth(1)
			.locator("[data-caption-id] p")
			.allTextContents();

		expect(leftColumnLines).toEqual([...utterances]);
		expect(rightColumnLines).toEqual(utterances.map((line) => `[JA] ${line}`));

		// Verify SECURITY.md public boundary: getBySlug never leaks ownerId or operator internals.
		const publicSession = await backend.callPublicQuery("sessions:getBySlug", {
			slug,
		});

		expect(publicSession.status).toBe("success");
		expect(publicSession.value).toBeDefined();
		expect(publicSession.value && "ownerId" in publicSession.value).toBe(false);
		expect(publicSession.value?.isLive).toBe(true);

		// Operator stops broadcast -> viewers transition cleanly to PAUSED while keeping all captions.
		await operatorControls
			.getByRole("button", { name: /Stop broadcast/i })
			.click();
		await operatorPage
			.getByRole("button", { name: "Stop", exact: true })
			.click();

		await expect(
			operatorControls.getByText("BROADCAST // STANDBY"),
		).toBeVisible();
		await expect(mobileViewer.getByText("PAUSED")).toBeVisible();
		await expect(desktopViewer.getByText("PAUSED")).toBeVisible();

		const mobileRowsAfterStop = await mobileViewer
			.locator("[data-caption-id] p")
			.allTextContents();

		expect(mobileRowsAfterStop).toEqual(
			utterances.map((line) => `[JA] ${line}`),
		);

		// Verify unauthenticated viewer context cannot access /broadcast/$slug directly.
		await desktopViewer.goto(`/broadcast/${slug}`);
		await expect(desktopViewer).toHaveURL(/\/login\?redirect=/);

		// Verify non-existent viewer slug and legacy /display/$slug route render clean fallbacks.
		await desktopViewer.goto("/view/nonexistent-event-slug");
		await expect(
			desktopViewer.getByText(/doesn’t exist|not found/i),
		).toBeVisible();

		allowConsoleErrorPattern(/status of 404/);
		await desktopViewer.goto(`/display/${slug}`);
		await expect(desktopViewer.getByText("PAGE NOT FOUND")).toBeVisible();
	});
});
