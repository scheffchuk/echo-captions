import {
	createEventAndEnterBroadcast,
	expect,
	openViewerSettingsSheet,
	signUpFirstOperator,
	test,
} from "./fixtures";

test.describe("Viewer language switching, readability controls, and reduced motion", () => {
	test("supports language switching, side-by-side display, text scaling, high contrast, and reload persistence", async ({
		scribe,
		openOperatorSurface,
		openViewerSurface,
	}) => {
		const { page: operatorPage } = await openOperatorSurface();

		await signUpFirstOperator(operatorPage);

		const slug = await createEventAndEnterBroadcast(operatorPage, {
			title: "Readability Showcase",
			additionalLanguages: ["Japanese", "Chinese"],
		});

		const operatorControls = operatorPage.getByRole("complementary", {
			name: "Broadcast controls",
		});

		const operatorCaptions = operatorPage.locator(
			'section[aria-label="Live captions"]',
		);

		// Deliver two commits and seal the broadcast cleanly.
		await operatorControls.getByRole("button", { name: /Go live/i }).click();
		await scribe.waitForConnection();
		await expect(
			operatorControls.getByText("BROADCAST // ON AIR"),
		).toBeVisible();
		scribe.emitCommit("Clear typography improves comprehension.", "en");
		scribe.emitCommit("High contrast keeps captions legible.", "en");
		await expect(
			operatorCaptions.getByText("High contrast keeps captions legible.", {
				exact: true,
			}),
		).toBeVisible();
		await operatorControls
			.getByRole("button", { name: /Stop broadcast/i })
			.click();
		await operatorPage
			.getByRole("button", { name: "Stop", exact: true })
			.click();
		await expect(
			operatorControls.getByText("BROADCAST // STANDBY"),
		).toBeVisible();

		// 1. Mobile viewer: language switching, text size scaling, high contrast, and persistence.
		const { page: mobileViewer } = await openViewerSurface({
			viewport: { width: 390, height: 844 },
		});

		await mobileViewer.goto(`/view/${slug}`);
		await expect(
			mobileViewer.getByText("Clear typography improves comprehension."),
		).toBeVisible();

		const captionLine = mobileViewer.locator("[data-caption-id] p").first();

		const defaultFontSize = await captionLine.evaluate((node) =>
			Number.parseFloat(window.getComputedStyle(node).fontSize),
		);

		// Open Caption settings drawer (hydration-safe).
		const settingsSheet = await openViewerSettingsSheet(mobileViewer);

		// Switch primary language to Japanese.
		await settingsSheet
			.locator("[data-viewer-lang-btn]", { hasText: "日本語" })
			.click();
		await expect(
			mobileViewer.getByText("[JA] Clear typography improves comprehension."),
		).toBeVisible();

		// Switch primary language to Chinese.
		await settingsSheet
			.locator("[data-viewer-lang-btn]", { hasText: "中文" })
			.click();
		await expect(
			mobileViewer.getByText("[ZH] Clear typography improves comprehension."),
		).toBeVisible();

		// Scale text size to Extra large and assert computed font-size grows.
		await mobileViewer.getByRole("radio", { name: "Extra large text" }).click();

		const largeFontSize = await captionLine.evaluate((node) =>
			Number.parseFloat(window.getComputedStyle(node).fontSize),
		);

		expect(largeFontSize).toBeGreaterThan(defaultFontSize * 1.25);

		// Toggle High contrast mode and assert class + WCAG pure black-on-white computed colors.
		await mobileViewer.getByRole("switch", { name: /High contrast/i }).click();

		const viewerMain = mobileViewer.locator("main.viewer-light");
		await expect(viewerMain).toHaveClass(/viewer-high-contrast/);

		const contrastColors = await viewerMain.evaluate((main) => {
			const mainStyle = window.getComputedStyle(main);
			const caption = main.querySelector("[data-caption-id] p");
			const captionStyle = caption ? window.getComputedStyle(caption) : null;

			return {
				background: mainStyle.backgroundColor,
				foreground: mainStyle.color,
				captionColor: captionStyle?.color ?? "",
			};
		});

		expect(contrastColors.background).toBe("rgb(255, 255, 255)");
		expect(contrastColors.foreground).toBe("rgb(0, 0, 0)");
		expect(contrastColors.captionColor).toBe("rgb(0, 0, 0)");

		// Reload and verify language, text scale, and high contrast all persist via localStorage.
		await mobileViewer.reload();
		await expect(
			mobileViewer.getByText("[ZH] Clear typography improves comprehension."),
		).toBeVisible();
		await expect(mobileViewer.locator("main.viewer-light")).toHaveClass(
			/viewer-high-contrast/,
		);

		const persistedFontSize = await mobileViewer
			.locator("[data-caption-id] p")
			.first()
			.evaluate((node) =>
				Number.parseFloat(window.getComputedStyle(node).fontSize),
			);

		expect(persistedFontSize).toBeCloseTo(largeFontSize, 1);

		// 2. Desktop wide viewer: side-by-side dual-language mode & independent column switching.
		const { page: desktopViewer } = await openViewerSurface({
			viewport: { width: 1280, height: 800 },
		});

		await desktopViewer.goto(`/view/${slug}`);

		const sideBySideButton = desktopViewer.getByRole("button", {
			name: /side by side/i,
		});

		await expect(async () => {
			if ((await sideBySideButton.getAttribute("aria-pressed")) !== "true") {
				await sideBySideButton.click();
			}

			await expect(sideBySideButton).toHaveAttribute("aria-pressed", "true", {
				timeout: 300,
			});
		}).toPass({ timeout: 10_000 });

		const bays = desktopViewer.locator("[data-caption-bay]");
		await expect(bays).toHaveCount(2);
		await expect(bays.nth(0)).toContainText(
			"Clear typography improves comprehension.",
		);
		await expect(bays.nth(1)).toContainText(
			"[JA] Clear typography improves comprehension.",
		);

		// Switch right column from Japanese to Chinese via Caption settings.
		const desktopSheet = await openViewerSettingsSheet(desktopViewer);

		await desktopSheet
			.locator('section[aria-label="Second column language"]')
			.locator("[data-viewer-lang-btn]", { hasText: "中文" })
			.click();

		await expect(bays.nth(1)).toContainText(
			"[ZH] Clear typography improves comprehension.",
		);
	});

	test("honors prefers-reduced-motion across both Operator and Audience Viewer surfaces", async ({
		scribe,
		openOperatorSurface,
		openViewerSurface,
	}) => {
		const { page: operatorPage } = await openOperatorSurface({
			reducedMotion: "reduce",
		});

		const { page: viewerPage } = await openViewerSurface({
			viewport: { width: 390, height: 844 },
			reducedMotion: "reduce",
		});

		await signUpFirstOperator(operatorPage);

		const slug = await createEventAndEnterBroadcast(operatorPage, {
			title: "Reduced Motion Check",
			additionalLanguages: ["Japanese"],
		});

		const operatorControls = operatorPage.getByRole("complementary", {
			name: "Broadcast controls",
		});

		const operatorCaptions = operatorPage.locator(
			'section[aria-label="Live captions"]',
		);

		await viewerPage.goto(`/view/${slug}`);
		await operatorControls.getByRole("button", { name: /Go live/i }).click();
		await scribe.waitForConnection();
		await expect(
			operatorControls.getByText("BROADCAST // ON AIR"),
		).toBeVisible();

		scribe.emitCommit("Motion-sensitive readers see calm entries.", "en");
		await expect(
			viewerPage.getByText("Motion-sensitive readers see calm entries."),
		).toBeVisible();
		await expect(
			operatorCaptions.getByText("Motion-sensitive readers see calm entries.", {
				exact: true,
			}),
		).toBeVisible();

		// Viewer: media query active and newest animated CaptionLine disables CSS animation.
		const viewerMotion = await viewerPage.evaluate(() => {
			const prefersReduced = window.matchMedia(
				"(prefers-reduced-motion: reduce)",
			).matches;

			const line = document.querySelector("[data-caption-id] p");
			const style = line ? window.getComputedStyle(line) : null;

			return {
				prefersReduced,
				animationName: style?.animationName ?? "",
			};
		});

		expect(viewerMotion.prefersReduced).toBe(true);
		expect(viewerMotion.animationName).toBe("none");

		// Operator: media query active, CaptionLine animation disabled, and broadcast rail transition disabled.
		const operatorMotion = await operatorPage.evaluate(() => {
			const prefersReduced = window.matchMedia(
				"(prefers-reduced-motion: reduce)",
			).matches;

			const line = document.querySelector("[data-caption-id] p");
			const lineStyle = line ? window.getComputedStyle(line) : null;
			const rail = document.querySelector("[data-broadcast-rail]");
			const railStyle = rail ? window.getComputedStyle(rail) : null;

			return {
				prefersReduced,
				animationName: lineStyle?.animationName ?? "",
				railTransitionProperty: railStyle?.transitionProperty ?? "",
			};
		});

		expect(operatorMotion.prefersReduced).toBe(true);
		expect(operatorMotion.animationName).toBe("none");
		expect(operatorMotion.railTransitionProperty).toBe("none");
	});
});
