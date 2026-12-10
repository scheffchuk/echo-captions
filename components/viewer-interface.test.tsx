// @vitest-environment jsdom

import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	type PublicSessionView,
	ViewerInterfaceView,
} from "@/components/viewer-interface";
import type { Id } from "@/convex/_generated/dataModel";
import type { CaptionFeedItem } from "@/lib/caption-feed-items";
import type { LanguagePair } from "@/lib/languages";

function asSessionId(raw: string): Id<"sessions"> {
	// SAFETY: Test-only synthetic Convex ID branded for fixture typing.
	return raw as Id<"sessions">;
}

function asBroadcastId(raw: string): Id<"broadcasts"> {
	// SAFETY: Test-only synthetic Convex ID branded for fixture typing.
	return raw as Id<"broadcasts">;
}

function makePublicSession(
	overrides: Partial<PublicSessionView> = {},
): PublicSessionView {
	return {
		_id: asSessionId("session_1"),
		title: "Product keynote 2026",
		slug: "keynote-26",
		audienceLanguages: ["en", "ja", "ko"],
		description: "Hall B",
		eventDate: Date.UTC(2026, 4, 15),
		isLive: false,
		activeBroadcast: null,
		...overrides,
	};
}

function makeFeedItem(
	id: string,
	textEn: string,
	textJa: string,
): CaptionFeedItem {
	return {
		id,
		segment: {
			sourceLanguage: "en",
			sourceText: textEn,
			translations: {
				en: textEn,
				ja: textJa,
			},
			status: "translated",
		},
	};
}

function ViewerHarness({
	initialSession,
	initialItems = [],
	initialPair = ["en"],
	isWideViewport = false,
}: {
	initialSession: PublicSessionView;
	initialItems?: CaptionFeedItem[];
	initialPair?: LanguagePair;
	isWideViewport?: boolean;
}) {
	const [session, setSession] = useState(initialSession);
	const [items, setItems] = useState(initialItems);
	const [languagePair, setLanguagePair] = useState<LanguagePair>(initialPair);

	return (
		<>
			<button
				type="button"
				onClick={() => {
					setSession((current) => ({
						...current,
						isLive: true,
						activeBroadcast: {
							_id: asBroadcastId("broadcast_1"),
							sequence: 1,
							status: "active",
							startedAt: Date.now() - (42 * 60 + 18) * 1000,
							lastCommitOrdinal: 1,
						},
					}));
					setItems([
						makeFeedItem("seg_1", "Welcome everyone", "みなさんようこそ"),
					]);
				}}
			>
				Simulate go live
			</button>
			<ViewerInterfaceView
				session={session}
				feedItems={items}
				feedStatus="Exhausted"
				languagePair={languagePair}
				onLanguagePairChange={setLanguagePair}
				isWideViewport={isWideViewport}
			/>
		</>
	);
}

describe("ViewerInterfaceView Option B", () => {
	beforeAll(() => {
		const values = new Map<string, string>();
		Object.defineProperty(globalThis, "localStorage", {
			configurable: true,
			value: {
				clear: () => values.clear(),
				getItem: (key: string) => values.get(key) ?? null,
				removeItem: (key: string) => values.delete(key),
				setItem: (key: string, value: string) => values.set(key, value),
			},
		});

		if (typeof globalThis.ResizeObserver === "undefined") {
			globalThis.ResizeObserver = class {
				observe() {}
				unobserve() {}
				disconnect() {}
			};
		}
	});

	beforeEach(() => {
		localStorage.clear();
		vi.clearAllMocks();
	});

	afterEach(() => {
		cleanup();
	});

	it("renders waiting state with NOT STARTED pip, tappable languages, and switches to live captions without reload", async () => {
		const user = userEvent.setup();

		render(<ViewerHarness initialSession={makePublicSession()} />);

		// Quiet status line: NOT STARTED pip + muted title, no header bar / power LED / Standby card
		const status = screen.getByRole("status");
		expect(status).toHaveTextContent("NOT STARTED");
		expect(screen.getByText("Product keynote 2026")).toBeInTheDocument();
		expect(document.querySelector("[data-hardware-bar]")).toBeNull();
		expect(document.querySelector("[data-power-led]")).toBeNull();
		expect(screen.queryByText("Standby")).not.toBeInTheDocument();

		// Waiting copy and full-width tappable language buttons
		expect(
			screen.getByText("Captions start when the speaker goes live."),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				"Pick your language now. This page updates by itself — keep it open.",
			),
		).toBeInTheDocument();

		const japaneseBtn = screen.getByRole("button", { name: /日本語/ });
		await user.click(japaneseBtn);
		expect(japaneseBtn).toHaveAttribute("aria-pressed", "true");
		expect(japaneseBtn).toHaveAttribute("data-tone", "primary");

		// Bottom key reflects chosen language
		const bottomKey = screen.getByRole("button", {
			name: /Caption settings \(日本語\)/,
		});

		expect(bottomKey).toHaveAttribute("aria-haspopup", "dialog");
		expect(bottomKey).toHaveAttribute("aria-expanded", "false");

		// Speaker goes live -> switches immediately to Japanese captions with LIVE elapsed pip
		await user.click(screen.getByRole("button", { name: "Simulate go live" }));

		expect(screen.getByRole("status")).toHaveTextContent(/LIVE 00:42:1[89]/);
		expect(screen.getByText("みなさんようこそ")).toBeInTheDocument();
		expect(
			screen.queryByText("Captions start when the speaker goes live."),
		).not.toBeInTheDocument();
	});

	it("shows PAUSED pip when broadcast is not live but captions exist", () => {
		render(
			<ViewerInterfaceView
				session={makePublicSession({ isLive: false })}
				feedItems={[makeFeedItem("seg_1", "First line", "最初の行")]}
				feedStatus="Exhausted"
				languagePair={["en"]}
				onLanguagePairChange={vi.fn()}
				isWideViewport={false}
			/>,
		);

		expect(screen.getByRole("status")).toHaveTextContent("PAUSED");
		expect(screen.getByText("First line")).toBeInTheDocument();
	});

	it("opens settings sheet to change language, 4-step text size, and high contrast immediately", async () => {
		const user = userEvent.setup();

		const liveSession = makePublicSession({
			isLive: true,
			activeBroadcast: {
				_id: asBroadcastId("broadcast_1"),
				sequence: 1,
				status: "active",
				startedAt: Date.now() - 5000,
				lastCommitOrdinal: 1,
			},
		});

		render(
			<ViewerHarness
				initialSession={liveSession}
				initialItems={[makeFeedItem("seg_1", "Hello world", "こんにちは世界")]}
				initialPair={["en"]}
			/>,
		);

		const bottomKey = screen.getByRole("button", {
			name: /Caption settings \(English\)/,
		});

		await user.click(bottomKey);

		const sheet = await screen.findByRole("dialog");
		expect(bottomKey).toHaveAttribute("aria-expanded", "true");

		// Switch language to Japanese
		await user.click(within(sheet).getByRole("button", { name: /日本語/ }));
		expect(screen.getByText("こんにちは世界")).toBeInTheDocument();

		// Select Extra large text size (2.0)
		await user.click(
			within(sheet).getByRole("radio", { name: "Extra large text" }),
		);
		expect(localStorage.getItem("echo-viewer-text-size")).toBe("2");

		// Toggle High contrast
		const contrastSwitch = within(sheet).getByRole("switch", {
			name: "High contrast",
		});

		await user.click(contrastSwitch);
		expect(localStorage.getItem("echo-viewer-high-contrast")).toBe("true");
		expect(document.querySelector("main")).toHaveClass("viewer-high-contrast");

		// Escape closes the sheet
		fireEvent.keyDown(document.body, { key: "Escape" });

		await waitFor(() => {
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		});
	});

	it("shows only one column on phones even for a stored pair, and offers side-by-side on wide screens", async () => {
		const user = userEvent.setup();

		const liveSession = makePublicSession({
			isLive: true,
			activeBroadcast: {
				_id: asBroadcastId("broadcast_1"),
				sequence: 1,
				status: "active",
				startedAt: Date.now(),
				lastCommitOrdinal: 1,
			},
		});

		const items = [makeFeedItem("seg_1", "English text", "日本語テキスト")];

		// Phone viewport with stored 2-language pair: only first column renders, no side-by-side key
		const { unmount } = render(
			<ViewerHarness
				initialSession={liveSession}
				initialItems={items}
				initialPair={["en", "ja"]}
				isWideViewport={false}
			/>,
		);

		expect(screen.getByText("English text")).toBeInTheDocument();
		expect(screen.queryByText("日本語テキスト")).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /side by side/i }),
		).not.toBeInTheDocument();

		unmount();

		// Wide viewport: shows side-by-side toggle and renders both columns when enabled
		render(
			<ViewerHarness
				initialSession={liveSession}
				initialItems={items}
				initialPair={["en"]}
				isWideViewport={true}
			/>,
		);

		expect(screen.getByText("English text")).toBeInTheDocument();
		expect(screen.queryByText("日本語テキスト")).not.toBeInTheDocument();

		const sideBySideBtn = screen.getByRole("button", {
			name: /side by side/i,
		});

		expect(sideBySideBtn).toHaveAttribute("aria-pressed", "false");

		await user.click(sideBySideBtn);

		expect(sideBySideBtn).toHaveAttribute("aria-pressed", "true");
		expect(screen.getByText("English text")).toBeInTheDocument();
		expect(screen.getByText("日本語テキスト")).toBeInTheDocument();
	});
});
