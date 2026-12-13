// @vitest-environment jsdom

import {
	cleanup,
	fireEvent,
	render,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { CaptionFeed } from "@/components/caption-feed";
import type { CaptionFeedItem } from "@/lib/caption-feed-items";
import type { CaptionSegment } from "@/lib/segment-display";

afterEach(() => {
	cleanup();
});

function segment(
	sourceText: string,
	overrides: Partial<CaptionSegment> = {},
): CaptionSegment {
	return {
		sourceText,
		sourceLanguage: "en",
		translations: {},
		status: "translated",
		...overrides,
	};
}

function item(id: string, sourceText: string): CaptionFeedItem {
	return { id, segment: segment(sourceText) };
}

function getScrollContainer(container: HTMLElement): HTMLElement {
	const node = container.querySelector(".overflow-y-auto");

	if (!(node instanceof HTMLElement)) {
		throw new Error("scroll container not found");
	}

	return node;
}

function mockOverflow(
	el: HTMLElement,
	metrics: { scrollHeight: number; clientHeight: number; scrollTop?: number },
) {
	let scrollHeight = metrics.scrollHeight;
	Object.defineProperty(el, "scrollHeight", {
		configurable: true,
		get: () => scrollHeight,
	});
	Object.defineProperty(el, "clientHeight", {
		configurable: true,
		get: () => metrics.clientHeight,
	});

	if (metrics.scrollTop !== undefined) {
		el.scrollTop = metrics.scrollTop;
	}

	return {
		setScrollHeight(next: number) {
			scrollHeight = next;
		},
	};
}

function Harness({
	initialItems,
	initialPartial = "",
}: {
	initialItems: CaptionFeedItem[];
	initialPartial?: string;
}) {
	const [items, setItems] = useState(initialItems);
	const [partialText, setPartialText] = useState(initialPartial);

	return (
		<div>
			<button
				type="button"
				onClick={() => setPartialText((text) => `${text} more words`)}
			>
				grow-partial
			</button>
			<button
				type="button"
				onClick={() =>
					setItems((prev) => [
						...prev,
						item(`seg-${prev.length + 1}`, `Line ${prev.length + 1}`),
					])
				}
			>
				add-line
			</button>
			<div style={{ height: 200 }}>
				<CaptionFeed
					items={items}
					languageCode="en"
					partialText={partialText}
					showPartial
				/>
			</div>
		</div>
	);
}

describe("CaptionFeed auto-scroll", () => {
	it("preserves the visible caption offset when a repair resizes an earlier row", () => {
		const view = render(
			<CaptionFeed
				items={[item("earlier", "Fallback"), item("reading", "Reading here")]}
				languageCode="en"
			/>,
		);

		const scroll = getScrollContainer(view.container);
		mockOverflow(scroll, {
			scrollHeight: 1000,
			clientHeight: 200,
			scrollTop: 220,
		});
		let readingTop = 200;

		for (const row of view.container.querySelectorAll<HTMLElement>(
			"[data-caption-id]",
		)) {
			row.getBoundingClientRect = () => {
				const top =
					(row.dataset.captionId === "earlier" ? 0 : readingTop) -
					scroll.scrollTop;

				return new DOMRect(0, top, 300, 100);
			};
		}

		fireEvent.scroll(scroll);
		readingTop = 360;
		view.rerender(
			<CaptionFeed
				items={[
					item("earlier", "A much longer repaired caption"),
					item("reading", "Reading here"),
				]}
				languageCode="en"
			/>,
		);
		expect(scroll.scrollTop).toBe(380);

		const readingRow = view.container.querySelector<HTMLElement>(
			'[data-caption-id="reading"]',
		);

		expect(readingRow?.getBoundingClientRect().top).toBe(-20);
	});
	it("scrolls to bottom when partialText grows while committed lines exist", async () => {
		const user = userEvent.setup();

		const view = render(
			<Harness
				initialItems={[item("seg-1", "Committed line")]}
				initialPartial="partial"
			/>,
		);

		const root = within(view.container);

		const scroll = getScrollContainer(view.container);

		const overflow = mockOverflow(scroll, {
			scrollHeight: 300,
			clientHeight: 120,
			scrollTop: 180,
		});

		overflow.setScrollHeight(480);
		await user.click(root.getByRole("button", { name: "grow-partial" }));

		await waitFor(() => {
			expect(scroll.scrollTop).toBe(480);
		});
	});

	it("scrolls to bottom when a new committed line is appended", async () => {
		const user = userEvent.setup();
		const view = render(<Harness initialItems={[item("seg-1", "First")]} />);
		const root = within(view.container);

		const scroll = getScrollContainer(view.container);

		const overflow = mockOverflow(scroll, {
			scrollHeight: 250,
			clientHeight: 120,
			scrollTop: 130,
		});

		overflow.setScrollHeight(400);
		await user.click(root.getByRole("button", { name: "add-line" }));

		await waitFor(() => {
			expect(scroll.scrollTop).toBe(400);
		});
	});

	it("does not auto-scroll after the user scrolls away from the bottom", async () => {
		const user = userEvent.setup();

		const view = render(
			<Harness
				initialItems={[item("seg-1", "Committed line")]}
				initialPartial="partial"
			/>,
		);

		const root = within(view.container);

		const scroll = getScrollContainer(view.container);

		const overflow = mockOverflow(scroll, {
			scrollHeight: 400,
			clientHeight: 120,
			scrollTop: 280,
		});

		scroll.scrollTop = 0;
		fireEvent.scroll(scroll);

		expect(
			root.getByRole("button", { name: "Jump to latest" }),
		).toBeInTheDocument();

		overflow.setScrollHeight(520);
		await user.click(root.getByRole("button", { name: "grow-partial" }));

		await waitFor(() => {
			expect(scroll.scrollTop).toBe(0);
		});
	});

	it("jump to latest re-pins and resumes following partialText", async () => {
		const user = userEvent.setup();

		const view = render(
			<Harness
				initialItems={[item("seg-1", "Committed line")]}
				initialPartial="partial"
			/>,
		);

		const root = within(view.container);

		const scroll = getScrollContainer(view.container);

		const overflow = mockOverflow(scroll, {
			scrollHeight: 400,
			clientHeight: 120,
			scrollTop: 280,
		});

		scroll.scrollTop = 0;
		fireEvent.scroll(scroll);

		overflow.setScrollHeight(400);
		await user.click(root.getByRole("button", { name: "Jump to latest" }));

		await waitFor(() => {
			expect(scroll.scrollTop).toBe(400);
		});

		overflow.setScrollHeight(560);
		await user.click(root.getByRole("button", { name: "grow-partial" }));

		await waitFor(() => {
			expect(scroll.scrollTop).toBe(560);
		});
	});

	it("renders speaker labels on speaker changes and updates them when speakers merge or are named", () => {
		const items: CaptionFeedItem[] = [
			{
				id: "seg-1",
				segment: segment("Welcome everyone.", {
					broadcastId: "b-1",
					speakerId: "speaker_0",
				}),
			},
			{
				id: "seg-2",
				segment: segment("Thanks for joining us.", {
					broadcastId: "b-1",
					speakerId: "speaker_1",
				}),
			},
			{
				id: "seg-3",
				segment: segment("Let's get started.", {
					broadcastId: "b-1",
					speakerId: "speaker_2",
				}),
			},
		];

		const { container, rerender } = render(
			<CaptionFeed
				items={items}
				languageCode="en"
				speakersByBroadcast={{
					"b-1": { aliases: {}, names: {} },
				}}
			/>,
		);

		const initialHeaders = Array.from(
			container.querySelectorAll("[data-caption-speaker]"),
		).map((node) => node.textContent);

		expect(initialHeaders).toEqual(["Speaker 1", "Speaker 2", "Speaker 3"]);

		// Merge speaker_1 into speaker_0 and infer Dana Kim as speaker_0's name:
		// seg-1 and seg-2 now share "Dana Kim", so seg-2's redundant header collapses.
		rerender(
			<CaptionFeed
				items={items}
				languageCode="en"
				speakersByBroadcast={{
					"b-1": {
						aliases: { speaker_1: "speaker_0" },
						names: { speaker_0: "Dana Kim" },
					},
				}}
				partialText="And now for our first topic"
				partialSpeakerLabel="Speaker 3"
				showPartial
			/>,
		);

		const updatedHeaders = Array.from(
			container.querySelectorAll("[data-caption-speaker]"),
		).map((node) => node.textContent);

		expect(updatedHeaders).toEqual(["Dana Kim", "Speaker 3"]);
	});
});
