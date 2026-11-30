import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Lcd } from "@/components/ui/lcd";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function PageLoading({ message = "Loading…" }: { message?: string }) {
	return (
		<main className="flex min-h-dvh items-center justify-center p-6">
			<Lcd tag="ECHO // STATUS" size="md">
				{message}
			</Lcd>
		</main>
	);
}

export function CaptionFeedSkeleton({ className }: { className?: string }) {
	return (
		<div className={cn("flex flex-col gap-3 p-4", className)}>
			<Skeleton lines={4} />
		</div>
	);
}

export function SessionNotFound({
	title = "Session not found",
	description = "This link may be wrong or the session was deleted.",
	variant = "operator",
}: {
	title?: string;
	description?: string;
	/** Audience sees host-facing recovery copy; operators get a dashboard link. */
	variant?: "operator" | "audience";
}) {
	const audienceDescription =
		description === "This link may be wrong or the session was deleted."
			? "Check the link with your host, or ask them to share it again."
			: description;

	return (
		<main className="flex min-h-dvh flex-col items-center justify-center p-6">
			<Card title="Signal" className="w-full max-w-md text-center">
				<div className="space-y-3 py-2">
					<p className="text-title font-mono uppercase tracking-wide">
						{title}
					</p>
					<p className="font-sans text-sm text-muted-foreground text-pretty">
						{variant === "audience" ? audienceDescription : description}
					</p>
					{variant === "operator" ? (
						<div className="pt-2">
							<Button tone="secondary" size="sm" render={<Link to="/" />}>
								Back to dashboard
							</Button>
						</div>
					) : null}
				</div>
			</Card>
		</main>
	);
}

export function DashboardEmptyState({ children }: { children?: ReactNode }) {
	return (
		<div
			data-engraved-box
			className="flex flex-col items-center justify-center px-8 py-14 text-center"
		>
			<Lcd tag="SESSIONS" size="sm">
				00
			</Lcd>
			<p className="mt-4 font-mono text-base font-medium uppercase tracking-wider text-foreground">
				No events
			</p>
			{children ? (
				<div className="mt-6 flex justify-center">{children}</div>
			) : null}
		</div>
	);
}

export function SessionGridSkeleton() {
	return (
		<div className="flex flex-col gap-3">
			{["sk-a", "sk-b", "sk-c"].map((key) => (
				<div key={key} data-session-strip className="p-4">
					<Skeleton lines={2} />
				</div>
			))}
		</div>
	);
}
