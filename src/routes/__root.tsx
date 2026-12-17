import {
	createRootRoute,
	type ErrorComponentProps,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { Analytics } from "@vercel/analytics/react";
import type { ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Hardware } from "@/components/ui/hardware";
import { Lcd } from "@/components/ui/lcd";
import { Toasts } from "@/components/ui/toaster";
import appCss from "../../app/globals.css?url";
import { getConvexUrl } from "../lib/env";

// Signal orange within sRGB gamut so primary keys stay distinct from danger red.
const ECHO_KEY_COLOR = { l: 0.65, c: 0.21, h: 43 } as const;

function getConvexOrigin(): string | null {
	try {
		return new URL(getConvexUrl()).origin;
	} catch {
		return null;
	}
}

export const Route = createRootRoute({
	head: () => {
		const convexOrigin = getConvexOrigin();

		return {
			meta: [
				{ charSet: "utf-8" },
				{
					name: "viewport",
					content: "width=device-width, initial-scale=1",
				},
				{ title: "Echo" },
				{
					name: "description",
					content:
						"Live captions for talks. You speak; the audience reads English, Chinese, or Japanese.",
				},
				{
					name: "theme-color",
					content: "#f5f5f2",
				},
				{ name: "apple-mobile-web-app-title", content: "Echo" },
				{ name: "generator", content: "Echo" },
			],
			links: [
				...(convexOrigin
					? [
							{
								rel: "preconnect",
								href: convexOrigin,
								crossOrigin: "anonymous" as const,
							},
							{ rel: "dns-prefetch", href: convexOrigin },
						]
					: []),
				{ rel: "stylesheet", href: appCss },
				{ rel: "manifest", href: "/manifest.json" },
			],
		};
	},
	component: RootComponent,
	notFoundComponent: NotFound,
	errorComponent: DefaultError,
});

function RootComponent() {
	return (
		<RootDocument>
			<Outlet />
		</RootDocument>
	);
}

function RootDocument({ children }: { children: ReactNode }) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<HeadContent />
			</head>
			<body className="antialiased bg-background text-foreground">
				<Hardware keyColor={ECHO_KEY_COLOR} className="min-h-dvh">
					{children}
					<Toasts />
				</Hardware>
				<Analytics />
				<Scripts />
			</body>
		</html>
	);
}

function NotFound() {
	return (
		<main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
			<Lcd tag="ERROR // 404" size="md">
				PAGE NOT FOUND
			</Lcd>
			<p className="max-w-sm font-sans text-sm text-muted-foreground">
				That link doesn’t exist. Check it and try again.
			</p>
		</main>
	);
}

function DefaultError({ error, reset }: ErrorComponentProps) {
	const message =
		error instanceof Error && error.message
			? error.message
			: "An unexpected error occurred.";

	return (
		<main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6">
			<div className="w-full max-w-md space-y-4">
				<Alert tone="danger" title="Something went wrong">
					{message}
				</Alert>
				<div className="flex justify-center">
					<Button tone="primary" onClick={reset}>
						Try again
					</Button>
				</div>
			</div>
		</main>
	);
}
