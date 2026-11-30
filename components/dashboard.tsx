import { Link, useNavigate } from "@tanstack/react-router";
import { useConvex, useMutation, useQuery } from "convex/react";
import { Copy, KeyRound, Link2, LogOut } from "lucide-react";
import { lazy, type ReactNode, Suspense, useState } from "react";
import { EchoWordmark } from "@/components/echo-wordmark";
import { LiveBadge } from "@/components/live-badge";
import {
	DashboardEmptyState,
	SessionGridSkeleton,
} from "@/components/loading-states";
import { OperatorChrome } from "@/components/operator-chrome";
import { SoundToggle } from "@/components/theme-toggle";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { Input, InputClear } from "@/components/ui/input";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
import { Lcd, LcdDigits } from "@/components/ui/lcd";
import { Separator } from "@/components/ui/separator";
import { toast } from "@/components/ui/toast";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getPublicConvexError } from "@/lib/expected-errors";
import { getCommonLanguageName } from "@/lib/languages";
import { setCachedSessionId } from "@/lib/session-id-cache";
import { getViewerUrl } from "@/lib/viewer-url";
import { useOperatorSessionActions } from "../src/lib/auth/operator";

const loadCreateEventForm = () =>
	import("@/components/create-event-form").then((mod) => ({
		default: mod.CreateEventForm,
	}));

const LazyCreateEventForm = lazy(loadCreateEventForm);

const LazyChangePasswordForm = lazy(() =>
	import("@/components/change-password-form").then((mod) => ({
		default: mod.ChangePasswordForm,
	})),
);

const LazyShareAudienceDialog = lazy(() =>
	import("@/components/share-audience-dialog").then((mod) => ({
		default: mod.ShareAudienceDialog,
	})),
);

const sessionDateFormatter = new Intl.DateTimeFormat(undefined, {
	month: "short",
	day: "numeric",
	year: "numeric",
});

const lastActivityFormatter = new Intl.DateTimeFormat(undefined, {
	month: "short",
	day: "numeric",
});

type DashboardSession = Doc<"sessions"> & { isLive: boolean };

function formatSessionDate(timestamp: number | undefined) {
	if (!timestamp) return null;

	return sessionDateFormatter.format(timestamp);
}

function formatLastActivity(timestamp: number | undefined) {
	if (!timestamp) return null;

	return `Active ${lastActivityFormatter.format(timestamp)}`;
}

function CreateEventLauncher({
	triggerVariant = "primary",
	onCreated,
}: {
	triggerVariant?: "primary" | "outline";
	onCreated: (slug: string) => void;
}) {
	const [mounted, setMounted] = useState(false);

	const triggerButton = (
		<Button
			tone={triggerVariant === "outline" ? "secondary" : "primary"}
			size={triggerVariant === "outline" ? "sm" : "default"}
			onPointerEnter={() => void loadCreateEventForm()}
			onFocus={() => void loadCreateEventForm()}
			onClick={() => setMounted(true)}
		>
			<Icon name="plus" size={14} />
			New event
		</Button>
	);

	if (!mounted) return triggerButton;

	return (
		<Suspense fallback={triggerButton}>
			<LazyCreateEventForm
				triggerVariant={triggerVariant}
				defaultOpen
				onCreated={onCreated}
			/>
		</Suspense>
	);
}

function formatLanguages(codes: string[]) {
	if (codes.length === 0) return "No languages";

	if (codes.length <= 3) {
		return codes.map(getCommonLanguageName).join(" · ");
	}

	return `${codes
		.slice(0, 2)
		.map(getCommonLanguageName)
		.join(" · ")} · +${codes.length - 2}`;
}

function formatSessionMeta(
	session: DashboardSession,
	opts?: { live?: boolean },
) {
	const parts = [
		formatSessionDate(session.eventDate),
		formatLanguages(session.audienceLanguages),
		opts?.live
			? null
			: formatLastActivity(session.lastActivityAt ?? session._creationTime),
	].filter(Boolean);

	return parts.join(" · ");
}

function sortSessions(sessions: Array<DashboardSession>) {
	return [...sessions].sort((a, b) => {
		if (a.isLive !== b.isLive) {
			return a.isLive ? -1 : 1;
		}

		const aTime = a.lastActivityAt ?? a._creationTime;
		const bTime = b.lastActivityAt ?? b._creationTime;

		return bTime - aTime;
	});
}

function matchesQuery(session: DashboardSession, query: string) {
	const q = query.trim().toLowerCase();

	if (!q) return true;

	return session.title.toLowerCase().includes(q);
}

function SessionActions({
	session,
	compact,
	deleting,
	onDelete,
}: {
	session: DashboardSession;
	compact: boolean;
	deleting: boolean;
	onDelete: () => void;
}) {
	const convex = useConvex();
	const link = useCopyToClipboard();
	const transcript = useCopyToClipboard();
	const labelClass = compact ? "sr-only sm:not-sr-only" : undefined;

	return (
		<>
			<Button
				size="sm"
				tone={compact ? "ghost" : "secondary"}
				disabled={deleting || link.state === "copying"}
				onClick={() =>
					void link.copy(
						() => getViewerUrl(session.slug),
						"Link copied",
						"Couldn't copy link. Try again.",
					)
				}
			>
				{link.state === "copied" ? (
					<Icon name="check" size={14} />
				) : (
					<Link2 className="size-3.5" />
				)}
				<span className={labelClass}>Share</span>
			</Button>
			<Button
				size="sm"
				tone="ghost"
				disabled={deleting || transcript.state === "copying"}
				onClick={() =>
					void transcript.copy(
						() =>
							convex.query(api.segments.transcriptText, {
								sessionId: session._id,
							}),
						"Copied",
						"Couldn't copy transcript. Try again.",
					)
				}
			>
				{transcript.state === "copied" ? (
					<Icon name="check" size={14} />
				) : (
					<Copy className="size-3.5" />
				)}
				<span className={labelClass}>Transcript</span>
			</Button>
			<Button
				size="sm"
				tone="ghost"
				className="hover:text-destructive"
				disabled={deleting}
				onClick={onDelete}
			>
				<Icon name="trash" size={14} />
				<span className={compact ? "sr-only" : undefined}>Delete</span>
			</Button>
		</>
	);
}

function LiveLaunchpad({
	session,
	actions,
}: {
	session: DashboardSession;
	actions: ReactNode;
}) {
	const cacheSession = () => setCachedSessionId(session.slug, session._id);

	return (
		<article data-live-card className="flex flex-col gap-6 p-6">
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div className="min-w-0 space-y-2">
					<LiveBadge />
					<h3 className="font-sans text-xl font-medium tracking-tight text-foreground text-balance">
						{session.title}
					</h3>
					<p className="font-mono text-xs text-muted-foreground text-pretty">
						{formatSessionMeta(session, { live: true })}
					</p>
				</div>
				<Lcd tag="SIGNAL" size="sm">
					ON AIR
				</Lcd>
			</div>

			<div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
				<Button
					tone="primary"
					size="lg"
					className="sm:min-w-48"
					render={
						<Link
							to="/broadcast/$slug"
							params={{ slug: session.slug }}
							onPointerEnter={cacheSession}
							onFocus={cacheSession}
							onClick={cacheSession}
						/>
					}
				>
					<Icon name="play" size={14} />
					Continue
				</Button>
				<div className="flex flex-wrap items-center gap-2">{actions}</div>
			</div>
		</article>
	);
}

function IdleSessionRow({
	session,
	actions,
}: {
	session: DashboardSession;
	actions: ReactNode;
}) {
	const cacheSession = () => setCachedSessionId(session.slug, session._id);

	return (
		<article
			data-session-strip
			className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
		>
			<div className="min-w-0 space-y-1">
				<Link
					to="/broadcast/$slug"
					params={{ slug: session.slug }}
					onPointerEnter={cacheSession}
					onFocus={cacheSession}
					onClick={cacheSession}
					className="block truncate font-sans text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
				>
					{session.title}
				</Link>
				<p className="truncate font-mono text-[11px] text-muted-foreground">
					{formatSessionMeta(session)}
				</p>
			</div>
			<div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
				<Button
					size="sm"
					tone="secondary"
					render={
						<Link
							to="/broadcast/$slug"
							params={{ slug: session.slug }}
							onPointerEnter={cacheSession}
							onFocus={cacheSession}
							onClick={cacheSession}
						/>
					}
				>
					Open
				</Button>
				{actions}
			</div>
		</article>
	);
}

export function Dashboard() {
	const { changePassword, signOut } = useOperatorSessionActions();
	const [passwordOpen, setPasswordOpen] = useState(false);
	const sessions = useQuery(api.sessions.listMine);
	const deleteSession = useMutation(api.sessions.deleteSession);

	const [sessionToDelete, setSessionToDelete] = useState<{
		id: Id<"sessions">;
		title: string;
	} | null>(null);

	const [deletingSessionId, setDeletingSessionId] =
		useState<Id<"sessions"> | null>(null);

	const [searchQuery, setSearchQuery] = useState("");

	const navigate = useNavigate();
	// Kept separate from shareOpen so the dialog content survives its close animation.
	const [createdSlug, setCreatedSlug] = useState<string | null>(null);
	const [shareOpen, setShareOpen] = useState(false);

	const showShare = (slug: string) => {
		setCreatedSlug(slug);
		setShareOpen(true);
	};

	const sortedSessions = sessions ? sortSessions(sessions) : undefined;
	const liveSessions: DashboardSession[] = [];
	const idleSessions: DashboardSession[] = [];

	if (sortedSessions) {
		for (const session of sortedSessions) {
			if (!matchesQuery(session, searchQuery)) continue;

			if (session.isLive) {
				liveSessions.push(session);
			} else {
				idleSessions.push(session);
			}
		}
	}

	const isLaunchpad = liveSessions.length > 0;
	const primaryLive = liveSessions[0];
	const otherLive = liveSessions.slice(1);
	const totalCount = sortedSessions?.length ?? 0;

	const confirmDelete = async () => {
		if (!sessionToDelete) return;

		setDeletingSessionId(sessionToDelete.id);

		try {
			await deleteSession({ sessionId: sessionToDelete.id });
			setSessionToDelete(null);
			toast.success("Deleted");
		} catch (err) {
			toast.error(
				getPublicConvexError(err, "Couldn't delete event. Try again.").message,
			);
		} finally {
			setDeletingSessionId(null);
		}
	};

	const sessionActions = (session: DashboardSession, compact: boolean) => (
		<SessionActions
			session={session}
			compact={compact}
			deleting={deletingSessionId === session._id}
			onDelete={() =>
				setSessionToDelete({ id: session._id, title: session.title })
			}
		/>
	);

	return (
		<OperatorChrome>
			<header data-hardware-bar className="sticky top-0 z-20 px-4 py-3 md:px-8">
				<div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
					<EchoWordmark size="title" />
					<div className="flex shrink-0 items-center gap-2">
						<SoundToggle />
						<Dialog open={passwordOpen} onOpenChange={setPasswordOpen}>
							<DialogTrigger render={<Button tone="secondary" size="sm" />}>
								<KeyRound className="size-3.5" />
								<span className="sr-only sm:not-sr-only">Password</span>
							</DialogTrigger>
							<DialogContent width="sm">
								<DialogHeader>
									<DialogTitle>Change password</DialogTitle>
								</DialogHeader>
								{passwordOpen ? (
									<Suspense fallback={null}>
										<LazyChangePasswordForm
											onChangePassword={changePassword}
											onDone={() => {
												setPasswordOpen(false);
												toast.success("Password updated");
											}}
										/>
									</Suspense>
								) : null}
							</DialogContent>
						</Dialog>
						<Button tone="secondary" size="sm" onClick={() => void signOut()}>
							<LogOut className="size-3.5" />
							<span className="sr-only sm:not-sr-only">Sign out</span>
						</Button>
					</div>
				</div>
			</header>

			<main className="p-4 md:p-8">
				<div className="mx-auto max-w-3xl space-y-8">
					<section className="min-w-0 space-y-6">
						{sessions === undefined ? (
							<SessionGridSkeleton />
						) : sessions === null ? null : sessions.length === 0 ? (
							<DashboardEmptyState>
								<CreateEventLauncher onCreated={showShare} />
							</DashboardEmptyState>
						) : (
							<>
								{isLaunchpad && primaryLive ? (
									<div className="space-y-4">
										<div className="flex items-center justify-between gap-4">
											<span data-kit="label" className="text-muted-foreground">
												Active broadcast
											</span>
											<CreateEventLauncher
												triggerVariant="outline"
												onCreated={showShare}
											/>
										</div>
										<LiveLaunchpad
											session={primaryLive}
											actions={sessionActions(primaryLive, false)}
										/>
										{otherLive.map((session) => (
											<LiveLaunchpad
												key={session._id}
												session={session}
												actions={sessionActions(session, false)}
											/>
										))}
									</div>
								) : (
									<div className="flex flex-wrap items-center justify-between gap-4">
										<div className="flex items-center gap-3">
											<h2 className="font-mono text-base font-medium uppercase tracking-[0.08em]">
												Events
											</h2>
											<Lcd size="sm">
												<LcdDigits
													value={String(totalCount).padStart(2, "0")}
												/>
											</Lcd>
										</div>
										<CreateEventLauncher onCreated={showShare} />
									</div>
								)}

								{(idleSessions.length > 0 ||
									searchQuery.trim() ||
									totalCount > 3) && (
									<div className="space-y-4">
										{isLaunchpad ? <Separator /> : null}
										<div className="flex flex-wrap items-center justify-between gap-3">
											{isLaunchpad ? (
												<span
													data-kit="label"
													className="text-muted-foreground"
												>
													Events ({idleSessions.length})
												</span>
											) : (
												<span />
											)}
											{totalCount > 3 || searchQuery.trim() ? (
												<div className="w-full sm:max-w-xs">
													<InputGroup>
														<InputGroupAddon>
															<Icon name="search" size={14} />
														</InputGroupAddon>
														<Input
															type="search"
															value={searchQuery}
															onValueChange={(value) => setSearchQuery(value)}
															placeholder="Search…"
															aria-label="Search events"
														/>
														<InputClear
															aria-label="Clear search"
															className="mr-1.5"
														/>
													</InputGroup>
												</div>
											) : null}
										</div>

										{idleSessions.length === 0 && searchQuery.trim() ? (
											<p className="font-mono text-xs text-muted-foreground">
												No matches.
											</p>
										) : (
											<div className="flex flex-col gap-2.5">
												{idleSessions.map((session) => (
													<IdleSessionRow
														key={session._id}
														session={session}
														actions={sessionActions(session, true)}
													/>
												))}
											</div>
										)}
									</div>
								)}
							</>
						)}
					</section>
				</div>

				{createdSlug ? (
					<Suspense fallback={null}>
						<LazyShareAudienceDialog
							slug={createdSlug}
							open={shareOpen}
							onOpenChange={setShareOpen}
							onContinue={() => {
								setShareOpen(false);
								void navigate({
									to: "/broadcast/$slug",
									params: { slug: createdSlug },
								});
							}}
						/>
					</Suspense>
				) : null}

				<AlertDialog
					open={sessionToDelete !== null}
					onOpenChange={(open) => {
						if (!open && deletingSessionId === null) {
							setSessionToDelete(null);
						}
					}}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Delete event</AlertDialogTitle>
							<AlertDialogDescription>
								{sessionToDelete
									? `This deletes "${sessionToDelete.title}" and all captions. You can't undo this.`
									: "You can't undo this."}
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel disabled={deletingSessionId !== null}>
								Cancel
							</AlertDialogCancel>
							<AlertDialogAction
								tone="danger"
								disabled={deletingSessionId !== null}
								onClick={(event) => {
									event.preventDefault();
									void confirmDelete();
								}}
							>
								{deletingSessionId ? "Deleting…" : "Delete"}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			</main>
		</OperatorChrome>
	);
}
