// @vitest-environment jsdom

import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ComponentProps, useState } from "react";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { BroadcastAudioDevices } from "@/components/broadcast-control-bar";
import { BroadcastWorkspaceView } from "@/components/broadcast-interface";
import { BROADCAST_PANEL_ID } from "@/components/broadcast-panel";
import {
	formatElapsedSeconds,
	formatLanguageRoute,
} from "@/components/broadcast-status-pip";
import type { useSessionOperatorCommits } from "@/hooks/use-session-operator-commits";
import type { LanguagePair } from "@/lib/languages";

const audioDevicesFixture: BroadcastAudioDevices = {
	devices: [
		{
			deviceId: "mic-1",
			groupId: "g-1",
			label: "MacBook Pro Microphone",
		},
	],
	loading: false,
	error: null,
	errorCause: null,
	hasPermission: true,
	requestMicrophoneAccess: vi.fn(),
};

const operatorCaptionsFixture: ReturnType<typeof useSessionOperatorCommits> = {
	commits: [],
	canLoadOlder: false,
	loadingOlder: false,
	loadOlder: vi.fn(),
	retry: vi.fn(),
	isRetrying: () => false,
};

type WorkspaceOverrides = Partial<
	ComponentProps<typeof BroadcastWorkspaceView>
>;

function WorkspaceHarness({
	overrides = {},
}: {
	overrides?: WorkspaceOverrides;
}) {
	const [languagePair, setLanguagePair] = useState<LanguagePair>(
		overrides.languagePair ?? ["en", "ja"],
	);

	const [stopConfirmOpen, setStopConfirmOpen] = useState(
		overrides.stopConfirmOpen ?? false,
	);

	const [glossaryOpen, setGlossaryOpen] = useState(
		overrides.glossaryOpen ?? false,
	);

	const isConnected = overrides.isConnected ?? false;

	const defaultRecordPress = () => {
		if (isConnected) {
			setStopConfirmOpen(true);
		}
	};

	return (
		<BroadcastWorkspaceView
			slug="keynote-26"
			title="Product keynote 2026"
			description="Hall B · English talk"
			onTitleChange={vi.fn()}
			onDescriptionChange={vi.fn()}
			spokenLanguages={["en"]}
			audienceLanguages={["en", "ja", "ko"]}
			isLive={isConnected}
			isConnected={isConnected}
			voiceState={isConnected ? "recording" : "idle"}
			broadcastStatus={isConnected ? "active" : undefined}
			broadcastStartedAt={
				isConnected ? Date.now() - 42 * 60 * 1000 - 18 * 1000 : null
			}
			deviceId="mic-1"
			onDeviceChange={vi.fn()}
			audioDevices={audioDevicesFixture}
			onRecordPress={overrides.onRecordPress ?? defaultRecordPress}
			languagePair={languagePair}
			onLanguageChange={setLanguagePair}
			feedItems={[]}
			operatorCaptions={operatorCaptionsFixture}
			glossaryCount={12}
			glossaryOpen={glossaryOpen}
			onGlossaryOpenChange={setGlossaryOpen}
			stopConfirmOpen={stopConfirmOpen}
			onStopConfirmOpenChange={setStopConfirmOpen}
			onConfirmStop={vi.fn()}
			abandonConfirmOpen={false}
			onAbandonConfirmOpenChange={vi.fn()}
			onConfirmAbandon={vi.fn()}
			abandoningBroadcast={false}
			{...overrides}
		/>
	);
}

function renderWorkspace(overrides: WorkspaceOverrides = {}) {
	const rootRoute = createRootRoute({
		component: () => <WorkspaceHarness overrides={overrides} />,
	});

	const indexRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/",
		component: () => null,
	});

	const router = createRouter({
		routeTree: rootRoute.addChildren([indexRoute]),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});

	return render(<RouterProvider router={router} />);
}

function getDesktopRail(): HTMLElement {
	const rail = document.getElementById(BROADCAST_PANEL_ID);

	if (!rail) {
		throw new Error("Expected desktop broadcast rail");
	}

	return rail;
}

describe("BroadcastWorkspaceView Option C", () => {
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

		if (!Element.prototype.scrollIntoView) {
			Element.prototype.scrollIntoView = () => {};
		}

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

	it("formats elapsed timer and language routes cleanly", () => {
		expect(formatElapsedSeconds(0)).toBe("00:00:00");
		expect(formatElapsedSeconds(42 * 60 + 18)).toBe("00:42:18");
		expect(formatElapsedSeconds(3661)).toBe("01:01:01");
		expect(formatLanguageRoute(["en"], ["en", "ja", "ko"])).toBe("en → ja, ko");
		expect(formatLanguageRoute(["en"], ["en"])).toBe("en");
	});

	it("renders the Option C split panel without CH tags or setup checklist", async () => {
		renderWorkspace();

		await waitFor(() => {
			expect(getDesktopRail()).toBeInTheDocument();
		});

		const rail = getDesktopRail();
		expect(within(rail).getByText("Product keynote 2026")).toBeInTheDocument();
		expect(within(rail).getByText("Hall B · English talk")).toBeInTheDocument();
		expect(within(rail).getByText("12 terms")).toBeInTheDocument();
		expect(
			within(rail).getByText("Readers pick their own language."),
		).toBeInTheDocument();
		expect(within(rail).getByText(/view\/keynote-26/)).toBeInTheDocument();

		expect(screen.queryByText(/CH 01/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/CH 02/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/READY TO GO LIVE/i)).not.toBeInTheDocument();
	});

	it("toggles collapse via button and backslash key and remembers state across reloads", async () => {
		const user = userEvent.setup();
		const view = renderWorkspace();

		await waitFor(() => {
			expect(getDesktopRail()).toBeInTheDocument();
		});

		const rail = getDesktopRail();

		const hideButton = within(rail).getByRole("button", {
			name: "Hide control panel",
		});

		expect(hideButton).toHaveAttribute("aria-expanded", "true");
		expect(hideButton).toHaveAttribute("aria-controls", BROADCAST_PANEL_ID);
		expect(hideButton).toHaveAttribute("aria-keyshortcuts", "\\");

		// Collapse via backslash shortcut
		fireEvent.keyDown(document.body, { key: "\\" });

		await waitFor(() => {
			expect(
				within(getDesktopRail()).getByRole("button", {
					name: "Show control panel",
				}),
			).toHaveAttribute("aria-expanded", "false");
		});
		expect(localStorage.getItem("echo-broadcast-panel-open")).toBe("false");

		// Status pip is visible and announced as live status while collapsed
		const statuses = screen.getAllByRole("status");
		expect(statuses.some((node) => node.textContent?.includes("Ready"))).toBe(
			true,
		);

		// Remounting restores the collapsed state from localStorage
		view.unmount();
		renderWorkspace();

		await waitFor(() => {
			expect(
				within(getDesktopRail()).getByRole("button", {
					name: "Show control panel",
				}),
			).toHaveAttribute("aria-expanded", "false");
		});

		// Re-open via click on the 40px edge tab
		await user.click(
			within(getDesktopRail()).getByRole("button", {
				name: "Show control panel",
			}),
		);

		expect(
			within(getDesktopRail()).getByRole("button", {
				name: "Hide control panel",
			}),
		).toHaveAttribute("aria-expanded", "true");
		expect(localStorage.getItem("echo-broadcast-panel-open")).toBe("true");
	});

	it("ignores backslash while typing in title input, textarea, contenteditable, popover, or dialog", async () => {
		const user = userEvent.setup();
		renderWorkspace();

		await waitFor(() => {
			expect(getDesktopRail()).toBeInTheDocument();
		});

		const rail = getDesktopRail();

		// 1. Editing the title input
		await user.click(
			within(rail).getByRole("button", { name: "Product keynote 2026" }),
		);

		const titleInput = within(rail).getByRole("textbox", {
			name: "Session title",
		});

		titleInput.focus();
		fireEvent.keyDown(titleInput, { key: "\\" });
		expect(
			within(rail).getByRole("button", { name: "Hide control panel" }),
		).toHaveAttribute("aria-expanded", "true");
		await user.keyboard("{Escape}");

		// 2. Typing in a textarea or contenteditable
		const textarea = document.createElement("textarea");
		document.body.appendChild(textarea);
		textarea.focus();
		fireEvent.keyDown(textarea, { key: "\\" });
		expect(
			within(rail).getByRole("button", { name: "Hide control panel" }),
		).toHaveAttribute("aria-expanded", "true");
		textarea.remove();

		const editable = document.createElement("div");
		editable.setAttribute("contenteditable", "true");
		Object.defineProperty(editable, "isContentEditable", { value: true });
		document.body.appendChild(editable);
		editable.focus();
		fireEvent.keyDown(editable, { key: "\\" });
		expect(
			within(rail).getByRole("button", { name: "Hide control panel" }),
		).toHaveAttribute("aria-expanded", "true");
		editable.remove();

		// 3. While the preview language popover is open
		await user.click(
			within(rail).getByRole("button", { name: "Display languages" }),
		);
		fireEvent.keyDown(document.body, { key: "\\" });
		expect(
			within(rail).getByRole("button", { name: "Hide control panel" }),
		).toHaveAttribute("aria-expanded", "true");
		await user.keyboard("{Escape}");
	});

	it("keeps Space working while collapsed and opens Stop confirmation dialog", async () => {
		localStorage.setItem("echo-broadcast-panel-open", "false");
		renderWorkspace({ isConnected: true });

		await waitFor(() => {
			expect(
				within(getDesktopRail()).getByRole("button", {
					name: "Show control panel",
				}),
			).toHaveAttribute("aria-expanded", "false");
		});

		// Live status pip shows LIVE with elapsed timer
		const statuses = screen.getAllByRole("status");
		expect(
			statuses.some((node) => /LIVE 00:42:1[89]/.test(node.textContent ?? "")),
		).toBe(true);

		// Press Space while collapsed -> opens Stop confirmation dialog
		fireEvent.keyDown(document.body, { key: " ", code: "Space" });

		await waitFor(() => {
			expect(screen.getByText("Stop broadcasting?")).toBeInTheDocument();
		});

		// Backslash is ignored while Stop confirmation dialog is open
		fireEvent.keyDown(document.body, { key: "\\" });
		expect(
			within(getDesktopRail()).getByRole("button", {
				name: "Show control panel",
			}),
		).toHaveAttribute("aria-expanded", "false");
	});

	it("shows locked mic while live and red Broadcast lost pip when lost", async () => {
		const liveView = renderWorkspace({ isConnected: true });

		await waitFor(() => {
			expect(getDesktopRail()).toBeInTheDocument();
		});

		expect(
			within(getDesktopRail()).getByText("locked while live"),
		).toBeInTheDocument();
		liveView.unmount();

		localStorage.setItem("echo-broadcast-panel-open", "false");
		renderWorkspace({ isConnected: false, broadcastStatus: "lost" });

		await waitFor(() => {
			const lostPip = document.querySelector(
				'[data-status-pip][data-tone="danger"]',
			);

			expect(lostPip).toBeInTheDocument();
			expect(lostPip).toHaveTextContent("Broadcast lost");
		});
	});
});
