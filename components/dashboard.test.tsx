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
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type DashboardSession, DashboardView } from "@/components/dashboard";
import type { Id } from "@/convex/_generated/dataModel";

function asSessionId(raw: string): Id<"sessions"> {
	// SAFETY: Test-only synthetic Convex ID branded for fixture typing.
	return raw as Id<"sessions">;
}

function asBroadcastId(raw: string): Id<"broadcasts"> {
	// SAFETY: Test-only synthetic Convex ID branded for fixture typing.
	return raw as Id<"broadcasts">;
}

function asUserId(raw: string): Id<"users"> {
	// SAFETY: Test-only synthetic Convex ID branded for fixture typing.
	return raw as Id<"users">;
}

function makeSession(
	overrides: Partial<DashboardSession> = {},
): DashboardSession {
	return {
		_id: overrides._id ?? asSessionId("session_1"),
		_creationTime: Date.UTC(2026, 4, 10, 9, 0, 0),
		ownerId: asUserId("user_1"),
		title: "Product keynote 2026",
		slug: "keynote-26",
		spokenLanguages: ["en"],
		audienceLanguages: ["en", "ja", "ko"],
		lastCommitSequence: 0,
		lastBroadcastSequence: 1,
		eventDate: Date.UTC(2026, 4, 15),
		lastActivityAt: Date.UTC(2026, 4, 15, 10, 0, 0),
		translationMappings: [],
		isLive: false,
		activeBroadcast: null,
		...overrides,
	};
}

function renderDashboard(
	overrides: Partial<ComponentProps<typeof DashboardView>> = {},
) {
	const onChangePassword = overrides.onChangePassword ?? vi.fn();
	const onSignOut = overrides.onSignOut ?? vi.fn();

	const onDeleteSession =
		overrides.onDeleteSession ?? vi.fn(async () => undefined);

	const onFetchTranscript =
		overrides.onFetchTranscript ?? vi.fn(async () => "Hello everyone.");

	const onNavigateToBroadcast = overrides.onNavigateToBroadcast ?? vi.fn();

	const rootRoute = createRootRoute({
		component: () => (
			<DashboardView
				sessions={overrides.sessions}
				onChangePassword={onChangePassword}
				onSignOut={onSignOut}
				onDeleteSession={onDeleteSession}
				onFetchTranscript={onFetchTranscript}
				onNavigateToBroadcast={onNavigateToBroadcast}
			/>
		),
	});

	const indexRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/",
		component: () => null,
	});

	const broadcastRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/broadcast/$slug",
		component: () => <div data-testid="broadcast-page">Broadcast</div>,
	});

	const router = createRouter({
		routeTree: rootRoute.addChildren([indexRoute, broadcastRoute]),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});

	const result = render(<RouterProvider router={router} />);

	return {
		...result,
		router,
		onChangePassword,
		onSignOut,
		onDeleteSession,
		onFetchTranscript,
		onNavigateToBroadcast,
	};
}

describe("DashboardView Option B", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		cleanup();
	});

	it("renders live card with status LCD, continue broadcast, audience QR, and equal-size header keys", async () => {
		const liveSession = makeSession({
			_id: asSessionId("session_live"),
			title: "Opening Keynote",
			slug: "opening-keynote",
			isLive: true,
			activeBroadcast: {
				_id: asBroadcastId("broadcast_1"),
				sequence: 1,
				status: "active",
				startedAt: Date.now() - (42 * 60 + 18) * 1000,
				lastCommitOrdinal: 4,
			},
		});

		const pastSession = makeSession({
			_id: asSessionId("session_past"),
			title: "Design Systems Talk",
			slug: "design-systems",
			isLive: false,
		});

		renderDashboard({ sessions: [liveSession, pastSession] });

		await waitFor(() => {
			expect(screen.getByText("Opening Keynote")).toBeInTheDocument();
		});

		// Header keys: "+ new event" and "account" share identical size="sm"
		const newEventBtn = screen.getByRole("button", { name: "New event" });
		const accountBtn = screen.getByRole("button", { name: "Account" });
		expect(newEventBtn).toHaveAttribute("data-size", "sm");
		expect(accountBtn).toHaveAttribute("data-size", "sm");

		// Removed separate header keys & Events LCD counter
		expect(
			screen.queryByRole("button", { name: "Sign out" }),
		).not.toBeInTheDocument();
		expect(screen.queryByText("SIGNAL")).not.toBeInTheDocument();

		// Live card has single LCD status display, continue button, and audience QR block
		const liveCard = document.querySelector("[data-live-card]");

		if (!(liveCard instanceof HTMLElement)) {
			throw new Error("Expected live card element");
		}

		expect(
			within(liveCard).getByText("BROADCAST // ON AIR"),
		).toBeInTheDocument();
		expect(within(liveCard).getByText(/LIVE 00:42:1[89]/)).toBeInTheDocument();
		expect(
			within(liveCard).getByRole("link", {
				name: /Continue broadcast/i,
			}),
		).toHaveAttribute("href", "/broadcast/opening-keynote");
		expect(
			within(liveCard).getByRole("button", {
				name: /Copy viewer link/i,
			}),
		).toBeInTheDocument();
		expect(
			within(liveCard).getByRole("button", {
				name: /Project QR code full screen/i,
			}),
		).toBeInTheDocument();

		// Past & upcoming section always shows search even with 1 idle event
		expect(screen.getByText("Past & upcoming")).toBeInTheDocument();
		expect(screen.getByLabelText("Search events")).toBeInTheDocument();
		expect(
			screen.getByText("··· holds share link, copy transcript and delete."),
		).toBeInTheDocument();

		// Idle rows no longer show standalone Open / Share / Transcript / Delete buttons
		expect(
			screen.queryByRole("link", { name: "Open" }),
		).not.toBeInTheDocument();
	});

	it("opens and closes the full-screen QR projection overlay via button, Escape, and tap", async () => {
		const user = userEvent.setup();

		const liveSession = makeSession({
			_id: asSessionId("session_live"),
			title: "Opening Keynote",
			slug: "opening-keynote",
			isLive: true,
			activeBroadcast: {
				_id: asBroadcastId("broadcast_1"),
				sequence: 1,
				status: "active",
				startedAt: Date.now(),
				lastCommitOrdinal: 0,
			},
		});

		renderDashboard({ sessions: [liveSession] });

		await waitFor(() => {
			expect(screen.getByText("Opening Keynote")).toBeInTheDocument();
		});

		await user.click(
			screen.getByRole("button", { name: /Project QR code full screen/i }),
		);

		const overlay = screen.getByRole("dialog", {
			name: /Projected QR code for Opening Keynote/i,
		});

		expect(overlay).toBeInTheDocument();

		fireEvent.keyDown(window, { key: "Escape" });

		await waitFor(() => {
			expect(
				screen.queryByRole("dialog", {
					name: /Projected QR code for Opening Keynote/i,
				}),
			).not.toBeInTheDocument();
		});

		await user.click(
			screen.getByRole("button", { name: /Project QR code full screen/i }),
		);

		const reopened = screen.getByRole("dialog", {
			name: /Projected QR code for Opening Keynote/i,
		});

		await user.click(reopened);

		await waitFor(() => {
			expect(
				screen.queryByRole("dialog", {
					name: /Projected QR code for Opening Keynote/i,
				}),
			).not.toBeInTheDocument();
		});
	});

	it("opens account menu for sound, change password, and sign out", async () => {
		const user = userEvent.setup();
		const { onSignOut } = renderDashboard({ sessions: [] });

		await waitFor(() => {
			expect(screen.getByText("No events")).toBeInTheDocument();
		});

		// Empty state keeps "+ new event" solely in the header
		expect(screen.getAllByRole("button", { name: "New event" })).toHaveLength(
			1,
		);

		await user.click(screen.getByRole("button", { name: "Account" }));

		expect(
			await screen.findByRole("menuitemcheckbox", { name: /Sound/i }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("menuitem", { name: /Change password/i }),
		).toBeInTheDocument();

		await user.click(screen.getByRole("menuitem", { name: /Sign out/i }));
		expect(onSignOut).toHaveBeenCalledTimes(1);
	});

	it("filters past & upcoming events and runs row overflow actions without opening the row", async () => {
		const user = userEvent.setup();

		const sessionA = makeSession({
			_id: asSessionId("session_a"),
			title: "Morning Workshop",
			slug: "morning-workshop",
		});

		const sessionB = makeSession({
			_id: asSessionId("session_b"),
			title: "Evening Panel",
			slug: "evening-panel",
		});

		const { onDeleteSession, router } = renderDashboard({
			sessions: [sessionA, sessionB],
		});

		await waitFor(() => {
			expect(screen.getByText("Morning Workshop")).toBeInTheDocument();
		});

		// No live card rendered when nothing is live
		expect(document.querySelector("[data-live-card]")).toBeNull();

		// Search filters rows by title
		await user.type(screen.getByLabelText("Search events"), "Evening");
		expect(screen.queryByText("Morning Workshop")).not.toBeInTheDocument();
		expect(screen.getByText("Evening Panel")).toBeInTheDocument();

		// Clicking overflow button opens menu without navigating away from "/"
		await user.click(
			screen.getByRole("button", { name: "More actions for Evening Panel" }),
		);
		expect(router.state.location.pathname).toBe("/");

		expect(
			await screen.findByRole("menuitem", { name: /Share link/i }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("menuitem", { name: /Copy transcript/i }),
		).toBeInTheDocument();

		await user.click(screen.getByRole("menuitem", { name: /Delete/i }));

		// Opens delete confirmation dialog
		const confirmDialog = await screen.findByRole("alertdialog");
		expect(within(confirmDialog).getByText("Delete event")).toBeInTheDocument();

		await user.click(
			within(confirmDialog).getByRole("button", { name: "Delete" }),
		);

		await waitFor(() => {
			expect(onDeleteSession).toHaveBeenCalledWith("session_b");
		});
	});
});
