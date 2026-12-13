// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BroadcastSpeechSettingsDialogView } from "@/components/broadcast-speech-settings";
import { DEFAULT_SPEECH_CONFIG } from "@/shared/speechConfig";

afterEach(() => {
	cleanup();
});

describe("BroadcastSpeechSettingsDialogView", () => {
	it("enforces mutual exclusions and saves updated speech config and vocabulary library", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn(async () => {});
		const onOpenChange = vi.fn();

		render(
			<BroadcastSpeechSettingsDialogView
				initialConfig={DEFAULT_SPEECH_CONFIG}
				initialLibraryText=""
				libraryLoaded
				glossaryKeytermCount={4}
				isLive={false}
				open
				onOpenChange={onOpenChange}
				onSave={onSave}
			/>,
		);

		expect(screen.getByText("Scribe v3 Live")).toBeInTheDocument();
		expect(
			screen.getByText(/4 glossary terms are also prompted automatically/),
		).toBeInTheDocument();

		// Toggling background audio filter turns off diarization & speaker names.
		const filterSwitch = screen.getByRole("switch", {
			name: /Filter background audio/i,
		});

		await user.click(filterSwitch);

		expect(
			screen.getByRole("switch", { name: /Identify speakers/i }),
		).toBeDisabled();

		// Add vocabulary library terms.
		const libraryInput = screen.getByLabelText("Vocabulary library");
		await user.type(libraryInput, "ElevenLabs\nScribe v3");

		await user.click(screen.getByRole("button", { name: "Save settings" }));

		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({
				commitStrategy: "turn_prediction",
				filterBackgroundAudio: true,
				diarize: false,
				inferSpeakerNames: false,
			}),
			"ElevenLabs\nScribe v3",
			true,
		);
	});

	it("locks speech settings while live and notes that glossary keyterms still update live", () => {
		render(
			<BroadcastSpeechSettingsDialogView
				initialConfig={DEFAULT_SPEECH_CONFIG}
				initialLibraryText=""
				libraryLoaded
				glossaryKeytermCount={0}
				isLive
				open
				onOpenChange={vi.fn()}
				onSave={vi.fn(async () => {})}
			/>,
		);

		expect(screen.getByText("Live broadcast in progress")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Save settings" }),
		).toBeDisabled();
	});
});
