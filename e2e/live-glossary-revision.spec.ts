import {
	createEventAndEnterBroadcast,
	expect,
	selectWaitingViewerLanguage,
	signUpFirstOperator,
	test,
} from "./fixtures";

test.describe("Live glossary / translation mapping revision updates", () => {
	test("updates glossary mid-broadcast, pushes keyterms to Scribe, and applies new revision only to subsequent commits", async ({
		backend,
		scribe,
		openOperatorSurface,
		openViewerSurface,
	}) => {
		const { page: operatorPage } = await openOperatorSurface();
		const { page: viewerPage } = await openViewerSurface();

		await signUpFirstOperator(operatorPage);

		const slug = await createEventAndEnterBroadcast(operatorPage, {
			title: "Glossary Live Talk",
			additionalLanguages: ["Japanese"],
		});

		await viewerPage.goto(`/view/${slug}`);
		await selectWaitingViewerLanguage(viewerPage, "日本語");

		const operatorControls = operatorPage.getByRole("complementary", {
			name: "Broadcast controls",
		});

		// Go live with no glossary mappings yet.
		await operatorControls.getByRole("button", { name: /Go live/i }).click();
		await scribe.waitForConnection();
		await expect(
			operatorControls.getByText("BROADCAST // ON AIR"),
		).toBeVisible();

		// Commit #1 uses default translation (no mapping revision).
		scribe.emitCommit("Echo uses Scribe for live captions.", "en");
		await expect(
			viewerPage.getByText("[JA] Echo uses Scribe for live captions."),
		).toBeVisible();

		// While STILL LIVE, open the glossary dialog and add a Japanese mapping for "Scribe".
		await operatorControls
			.getByRole("button", { name: /^glossary \d+ terms?$/i })
			.click();
		const dialog = operatorPage.getByRole("dialog", { name: "Glossary" });
		await expect(dialog).toBeVisible();

		await dialog.getByRole("button", { name: "Add mapping" }).click();
		await dialog.getByPlaceholder("e.g. shici").fill("Scribe");
		await dialog.getByRole("combobox").click();
		await operatorPage.getByRole("option", { name: "Japanese" }).click();
		await dialog.getByPlaceholder("e.g. poetry").fill("スクライブ特化");

		await dialog.getByRole("button", { name: "Save glossary" }).click();
		await expect(dialog).toHaveCount(0);

		// Live Scribe WebSocket receives update_keyterms automatically!
		const updatedKeyterms = await scribe.waitForKeytermUpdate("Scribe");
		expect(updatedKeyterms).toContain("Scribe");

		// Broadcast remains LIVE uninterrupted.
		await expect(
			operatorControls.getByText("BROADCAST // ON AIR"),
		).toBeVisible();
		await expect(operatorControls.getByText("1 term")).toBeVisible();

		// Commit #2 uses the new Mapping revision and replaces "Scribe" verbatim in Japanese.
		scribe.emitCommit("Scribe handles turn prediction.", "en");
		await expect(
			viewerPage.getByText("[JA] スクライブ特化 handles turn prediction."),
		).toBeVisible();

		// Commit #1 keeps its original translation (immutable revision snapshot invariant).
		const viewerLines = await viewerPage
			.locator("[data-caption-id] p")
			.allTextContents();

		expect(viewerLines).toEqual([
			"[JA] Echo uses Scribe for live captions.",
			"[JA] スクライブ特化 handles turn prediction.",
		]);

		const state = await backend.inspect();
		expect(state.mappingRevisions).toHaveLength(1);
		expect(
			state.acceptedCommits[0]?.translationMappingRevisionId,
		).toBeUndefined();
		expect(state.acceptedCommits[1]?.translationMappingRevisionId).toBe(
			state.mappingRevisions[0]?._id,
		);
	});

	test("detects optimistic concurrency revision conflicts when glossary changes in another tab", async ({
		backend,
		openOperatorSurface,
	}) => {
		const { page: operatorPage } = await openOperatorSurface();

		await signUpFirstOperator(operatorPage);

		const slug = await createEventAndEnterBroadcast(operatorPage, {
			title: "Conflict Guard Talk",
			additionalLanguages: ["Japanese"],
		});

		const operatorControls = operatorPage.getByRole("complementary", {
			name: "Broadcast controls",
		});

		// Operator opens glossary and drafts a mapping locally.
		await operatorControls.getByRole("button", { name: /glossary/i }).click();
		const dialog = operatorPage.getByRole("dialog", { name: "Glossary" });
		await dialog.getByRole("button", { name: "Add mapping" }).click();
		await dialog.getByPlaceholder("e.g. shici").fill("Convex");
		await dialog.getByRole("combobox").click();
		await operatorPage.getByRole("option", { name: "Japanese" }).click();
		await dialog.getByPlaceholder("e.g. poetry").fill("コンベックス");

		// Simulate another tab saving a newer revision while this draft is open.
		await backend.bumpGlossaryRevision(slug, [
			{ term: "Echo", targetLanguage: "ja", translation: "エコー" },
		]);

		// Live reconciliation detects the conflict immediately and locks Save until reloaded.
		await expect(dialog.getByText("Revision conflict")).toBeVisible();
		await expect(
			dialog.getByRole("button", { name: "Save glossary" }),
		).toBeDisabled();
		await expect(
			dialog.getByRole("button", { name: "Reload glossary" }),
		).toBeVisible();

		// Reloading reconciles with the concurrent revision cleanly.
		await dialog.getByRole("button", { name: "Reload glossary" }).click();
		await expect(dialog.getByPlaceholder("e.g. shici")).toHaveValue("Echo");
		await expect(dialog.getByPlaceholder("e.g. poetry")).toHaveValue("エコー");
	});
});
