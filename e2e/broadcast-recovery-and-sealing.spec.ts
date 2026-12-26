import {
	createEventAndEnterBroadcast,
	expect,
	selectWaitingViewerLanguage,
	signUpFirstOperator,
	test,
} from "./fixtures";

test.describe("Broadcast interruption, Lost Broadcast recovery, and drain-before-seal", () => {
	test("recovers a Lost Broadcast, drains in-flight translations before sealing, and preserves exact caption order", async ({
		backend,
		scribe,
		allowConsoleErrorPattern,
		openOperatorSurface,
		openViewerSurface,
	}) => {
		const { page: operatorPage } = await openOperatorSurface();
		const { page: viewerPage } = await openViewerSurface();

		await signUpFirstOperator(operatorPage);

		const slug = await createEventAndEnterBroadcast(operatorPage, {
			title: "Recovery Drill",
			additionalLanguages: ["Japanese"],
		});

		await viewerPage.goto(`/view/${slug}`);
		await selectWaitingViewerLanguage(viewerPage, "日本語");

		const operatorControls = operatorPage.getByRole("complementary", {
			name: "Broadcast controls",
		});

		const operatorCaptions = operatorPage.locator(
			'section[aria-label="Live captions"]',
		);

		// Start Broadcast #1 and deliver commit #1.
		await operatorControls.getByRole("button", { name: /Go live/i }).click();
		await scribe.waitForConnection();
		await expect(
			operatorControls.getByText("BROADCAST // ON AIR"),
		).toBeVisible();

		scribe.emitCommit("Before network interruption.", "en");
		await expect(
			viewerPage.getByText("[JA] Before network interruption."),
		).toBeVisible();

		// Simulate broadcaster loss: server expires heartbeat -> lost, and Scribe socket drops.
		// When the client's unexpected-disconnect handler attempts stop() on an already-lost broadcast,
		// the server rejects it to preserve the Lost Broadcast for Resume/Abandon.
		allowConsoleErrorPattern(
			/\[CONVEX M\(broadcasts:stop\)\] Resume or abandon the Lost Broadcast before stopping it/,
		);
		await backend.markBroadcastLost(slug);
		scribe.simulateUnexpectedDrop(1006, "Simulated network outage");

		// Operator sees Lost Broadcast alert & LCD; Viewer transitions out of LIVE while keeping commit #1.
		await expect(operatorControls.getByText("BROADCAST // LOST")).toBeVisible();
		await expect(
			operatorCaptions.getByText("Broadcast connection lost"),
		).toBeVisible();
		await expect(viewerPage.getByText("PAUSED")).toBeVisible();
		await expect(
			viewerPage.getByText("[JA] Before network interruption."),
		).toBeVisible();

		// Operator resumes the SAME Lost Broadcast (sequence 1, ordinal continues at 2).
		await operatorCaptions
			.getByRole("button", { name: "Resume", exact: true })
			.click();
		await scribe.waitForConnection();

		await expect(
			operatorControls.getByText("BROADCAST // ON AIR"),
		).toBeVisible();
		await expect(
			operatorCaptions.getByText("Broadcast connection lost"),
		).toHaveCount(0);
		await expect(viewerPage.getByText(/^LIVE\b/)).toBeVisible();

		// Deliver commit #2 immediately.
		scribe.emitCommit("Resumed on the same broadcast.", "en");
		await expect(
			viewerPage.getByText("[JA] Resumed on the same broadcast."),
		).toBeVisible();

		// Hold translations so commit #3 stays in-flight when Operator clicks Stop.
		await backend.setTranslationMode("hold");
		scribe.emitCommit("Final sentence still translating.", "en");
		await expect(
			operatorCaptions
				.getByText("Final sentence still translating.", { exact: true })
				.first(),
		).toBeVisible();

		// Operator stops while commit #3 is draining -> broadcast enters stopping/FINISHING state.
		await operatorControls
			.getByRole("button", { name: /Stop broadcast/i })
			.click();
		await operatorPage
			.getByRole("button", { name: "Stop", exact: true })
			.click();

		await expect(
			operatorControls.getByText("BROADCAST // FINISHING"),
		).toBeVisible();
		await expect(
			operatorCaptions.getByText(
				"Finishing captions from the previous broadcast…",
			),
		).toBeVisible();

		const midDrainState = await backend.inspect();
		expect(midDrainState.broadcasts).toHaveLength(1);
		expect(midDrainState.broadcasts[0]?.status).toBe("stopping");
		expect(midDrainState.broadcasts[0]?.finalCommitOrdinal).toBe(3);
		expect(midDrainState.broadcasts[0]?.pendingCommitCount).toBe(1);

		// Release the held translation -> commit #3 publishes and broadcast seals cleanly!
		const released = await backend.releaseTranslations();
		expect(released).toBe(1);

		await expect(
			operatorControls.getByText("BROADCAST // STANDBY"),
		).toBeVisible();
		await expect(
			viewerPage.getByText("[JA] Final sentence still translating."),
		).toBeVisible();
		await expect(viewerPage.getByText("PAUSED")).toBeVisible();

		// Verify exact order, zero drops, zero duplicates on both Viewer and backend state.
		const viewerLines = await viewerPage
			.locator("[data-caption-id] p")
			.allTextContents();

		expect(viewerLines).toEqual([
			"[JA] Before network interruption.",
			"[JA] Resumed on the same broadcast.",
			"[JA] Final sentence still translating.",
		]);

		const finalState = await backend.inspect();
		expect(finalState.broadcasts).toHaveLength(1);
		expect(finalState.broadcasts[0]?.sequence).toBe(1);
		expect(finalState.broadcasts[0]?.status).toBe("sealed");
		expect(finalState.broadcasts[0]?.finalCommitOrdinal).toBe(3);
		expect(finalState.broadcasts[0]?.pendingCommitCount).toBe(0);
		expect(finalState.segments.map((segment) => segment.commitOrdinal)).toEqual(
			[1, 2, 3],
		);
	});

	test("abandons a Lost Broadcast tail cleanly and allows a new Broadcast sequence to continue", async ({
		backend,
		scribe,
		allowConsoleErrorPattern,
		openOperatorSurface,
		openViewerSurface,
	}) => {
		const { page: operatorPage } = await openOperatorSurface();
		const { page: viewerPage } = await openViewerSurface();

		await signUpFirstOperator(operatorPage);

		const slug = await createEventAndEnterBroadcast(operatorPage, {
			title: "Abandon Tail Drill",
			additionalLanguages: ["Japanese"],
		});

		await viewerPage.goto(`/view/${slug}`);
		await selectWaitingViewerLanguage(viewerPage, "日本語");

		const operatorControls = operatorPage.getByRole("complementary", {
			name: "Broadcast controls",
		});

		const operatorCaptions = operatorPage.locator(
			'section[aria-label="Live captions"]',
		);

		// Broadcast #1 starts and delivers commit #1.
		await operatorControls.getByRole("button", { name: /Go live/i }).click();
		await scribe.waitForConnection();
		await expect(
			operatorControls.getByText("BROADCAST // ON AIR"),
		).toBeVisible();
		scribe.emitCommit("First broadcast commit.", "en");
		await expect(
			viewerPage.getByText("[JA] First broadcast commit."),
		).toBeVisible();

		// Simulate lost broadcast.
		allowConsoleErrorPattern(
			/\[CONVEX M\(broadcasts:stop\)\] Resume or abandon the Lost Broadcast before stopping it/,
		);
		await backend.markBroadcastLost(slug);
		scribe.simulateUnexpectedDrop(1006, "Tab closed abruptly");
		await expect(operatorControls.getByText("BROADCAST // LOST")).toBeVisible();

		// Operator explicitly abandons the unknown tail via confirmation dialog.
		await operatorCaptions
			.getByRole("button", { name: "Abandon tail", exact: true })
			.click();
		await expect(
			operatorPage.getByText("Abandon lost broadcast?"),
		).toBeVisible();
		await operatorPage
			.getByRole("alertdialog")
			.getByRole("button", { name: "Abandon tail" })
			.click();

		await expect(operatorPage.getByRole("alertdialog")).toHaveCount(0);
		await expect(
			operatorControls.getByText("BROADCAST // STANDBY"),
		).toBeVisible();

		// Operator can now start Broadcast #2 cleanly.
		const goLiveButton = operatorControls.getByRole("button", {
			name: /Go live/i,
		});

		await expect(goLiveButton).toBeEnabled();
		await goLiveButton.click();
		await scribe.waitForConnection();
		await expect(
			operatorControls.getByText("BROADCAST // ON AIR"),
		).toBeVisible();

		scribe.emitCommit("Second broadcast commit.", "en");
		await expect(
			viewerPage.getByText("[JA] Second broadcast commit."),
		).toBeVisible();

		// Stop Broadcast #2 cleanly.
		await operatorControls
			.getByRole("button", { name: /Stop broadcast/i })
			.click();
		await operatorPage
			.getByRole("button", { name: "Stop", exact: true })
			.click();
		await expect(
			operatorControls.getByText("BROADCAST // STANDBY"),
		).toBeVisible();

		// Verify both broadcasts sealed cleanly and captions stayed ordered without duplicates.
		const viewerLines = await viewerPage
			.locator("[data-caption-id] p")
			.allTextContents();

		expect(viewerLines).toEqual([
			"[JA] First broadcast commit.",
			"[JA] Second broadcast commit.",
		]);

		const state = await backend.inspect();
		expect(state.broadcasts).toHaveLength(2);
		expect(state.broadcasts[0]?.sequence).toBe(1);
		expect(state.broadcasts[0]?.status).toBe("sealed");
		expect(state.broadcasts[0]?.finalCommitOrdinal).toBe(1);
		expect(state.broadcasts[1]?.sequence).toBe(2);
		expect(state.broadcasts[1]?.status).toBe("sealed");
		expect(state.broadcasts[1]?.finalCommitOrdinal).toBe(1);
	});
});
