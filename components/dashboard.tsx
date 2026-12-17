import { Link, useNavigate } from "@tanstack/react-router";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ChevronRight } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import {
	type BroadcastDisplayState,
	BroadcastStatusLcd,
	useBroadcastElapsedSeconds,
} from "@/components/broadcast-status-pip";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DashboardAccountMenu } from "@/components/dashboard-account-menu";
import { DashboardSessionMenu } from "@/components/dashboard-session-menu";
import { EchoWordmark } from "@/components/echo-wordmark";
import {
	DashboardEmptyState,
	SessionGridSkeleton,
} from "@/components/loading-states";
import { OperatorChrome } from "@/components/operator-chrome";
import { SharePanel } from "@/components/share-panel";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { Input, InputClear } from "@/components/ui/input";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
import { toast } from "@/components/ui/toast";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
	formatElapsedSeconds,
	formatLanguageRoute,
} from "@/lib/broadcast-status";
import { getPublicConvexError } from "@/lib/expected-errors";
import { getCommonLanguageName } from "@/lib/languages";
import { setCachedSessionId } from "@/lib/session-id-cache";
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

export type DashboardSession = NonNullable<
	FunctionReturnType<typeof api.sessions.listMine>
>[number];

function formatSessionDate(timestamp: number | undefined) {
	if (!timestamp) return null;

	return sessionDateFormatter.format(timestamp);
}

function CreateEventLauncher({
	onCreated,
}: {
	onCreated: (slug: string) => void;
}) {
	const [mounted, setMounted] = useState(false);

	const triggerButton = (
		<Button
			type="button"
			tone="primary"
			size="sm"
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
				triggerVariant="primary"
				triggerSize="sm"
				defaultOpen
				onCreated={onCreated}
			/>
		</Suspense>
	);
}

function formatLanguages(codes: readonly string[]) {
	if (codes.length === 0) return "No languages";

	if (codes.length <= 3) {
		return codes.map(getCommonLanguageName).join(" · ");
	}

	return `${codes
		.slice(0, 2)
		.map(getCommonLanguageName)
		.join(" · ")} · +${codes.length - 2}`;
}

function formatSessionMeta(session: DashboardSession) {
	const dateTimestamp =
		session.eventDate ?? session.lastActivityAt ?? session._creationTime;

	const parts = [
		formatSessionDate(dateTimestamp),
		formatLanguages(session.audienceLanguages),
	].filter(Boolean);

	return parts.join(" · ");
}

function sortSessions(sessions: readonly DashboardSession[]) {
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

function deriveDashboardLiveDisplayState(
	session: DashboardSession,
): BroadcastDisplayState {
	if (session.activeBroadcast?.status === "lost") return "lost";

	if (session.activeBroadcast?.status === "stopping") return "stopping";

	return "live";
}

function LiveLaunchpad({ session }: { session: DashboardSession }) {
	const cacheSession = () => setCachedSessionId(session.slug, session._id);
	const displayState = deriveDashboardLiveDisplayState(session);

	const elapsedSeconds = useBroadcastElapsedSeconds(
		session.activeBroadcast?.startedAt,
		displayState === "live",
	);

	const elapsedLabel = formatElapsedSeconds(elapsedSeconds);

	const languageRoute = formatLanguageRoute(session.audienceLanguages);

	return (
		<article
			data-live-card
			className="grid grid-cols-1 overflow-hidden md:grid-cols-[minmax(0,1fr)_280px]"
		>
			<div className="flex min-w-0 flex-col justify-between gap-5 p-5 sm:p-6">
				<div className="min-w-0 space-y-1.5">
					<h2 className="font-sans text-xl font-medium tracking-tight text-foreground text-balance">
						{session.title}
					</h2>
					<p className="font-mono text-xs text-muted-foreground text-pretty">
						{formatSessionMeta(session)}
					</p>
				</div>

				<BroadcastStatusLcd
					state={displayState}
					elapsedLabel={elapsedLabel}
					languageRoute={languageRoute}
				/>

				<Button
					tone="primary"
					size="lg"
					className="w-full"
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
					Continue broadcast
				</Button>
			</div>

			<div className="border-t border-border p-5 sm:p-6 md:border-t-0 md:border-l">
				<SharePanel
					slug={session.slug}
					layout="card"
					showProjectQr
					eventTitle={session.title}
				/>
			</div>
		</article>
	);
}

function IdleSessionRow({
	session,
	deleting,
	onCopyTranscript,
	onDelete,
}: {
	session: DashboardSession;
	deleting: boolean;
	onCopyTranscript: () => Promise<string>;
	onDelete: () => void;
}) {
	const cacheSession = () => setCachedSessionId(session.slug, session._id);

	return (
		<article
			data-session-strip
			className="group relative flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-white/60"
		>
			<div className="min-w-0 flex-1 space-y-1">
				<Link
					to="/broadcast/$slug"
					params={{ slug: session.slug }}
					onPointerEnter={cacheSession}
					onFocus={cacheSession}
					onClick={cacheSession}
					className="block truncate rounded-sm font-sans text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:inset-0 after:content-['']"
				>
					{session.title}
				</Link>
				<p className="truncate font-mono text-[11px] text-muted-foreground">
					{formatSessionMeta(session)}
				</p>
			</div>
			<div className="flex shrink-0 items-center gap-1">
				<DashboardSessionMenu
					slug={session.slug}
					title={session.title}
					deleting={deleting}
					onCopyTranscript={onCopyTranscript}
					onDelete={onDelete}
				/>
				<ChevronRight
					className="size-4 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5"
					aria-hidden
				/>
			</div>
		</article>
	);
}

function partitionDashboardSessions(
	sessions: readonly DashboardSession[] | null | undefined,
	searchQuery: string,
) {
	const liveSessions: DashboardSession[] = [];
	const allIdleSessions: DashboardSession[] = [];
	const filteredIdleSessions: DashboardSession[] = [];

	if (!sessions) {
		return { liveSessions, allIdleSessions, filteredIdleSessions };
	}

	for (const session of sortSessions(sessions)) {
		if (session.isLive) {
			liveSessions.push(session);
		} else {
			allIdleSessions.push(session);

			if (matchesQuery(session, searchQuery)) {
				filteredIdleSessions.push(session);
			}
		}
	}

	return { liveSessions, allIdleSessions, filteredIdleSessions };
}

function IdleSessionsSection({
	filteredIdleSessions,
	searchQuery,
	onSearchQueryChange,
	deletingSessionId,
	onFetchTranscript,
	onRequestDelete,
}: {
	filteredIdleSessions: readonly DashboardSession[];
	searchQuery: string;
	onSearchQueryChange: (value: string) => void;
	deletingSessionId: Id<"sessions"> | null;
	onFetchTranscript: (sessionId: Id<"sessions">) => Promise<string>;
	onRequestDelete: (session: { id: Id<"sessions">; title: string }) => void;
}) {
	const hasNoMatches =
		filteredIdleSessions.length === 0 && searchQuery.trim().length > 0;

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 data-kit="label" className="text-muted-foreground">
					Past &amp; upcoming
				</h2>
				<div className="w-full sm:max-w-xs">
					<InputGroup>
						<InputGroupAddon>
							<Icon name="search" size={14} />
						</InputGroupAddon>
						<Input
							type="search"
							value={searchQuery}
							onValueChange={onSearchQueryChange}
							placeholder="Search…"
							aria-label="Search events"
						/>
						<InputClear aria-label="Clear search" className="mr-1.5" />
					</InputGroup>
				</div>
			</div>

			{hasNoMatches ? (
				<p className="font-mono text-xs text-muted-foreground">No matches.</p>
			) : (
				<>
					<div className="flex flex-col gap-2.5">
						{filteredIdleSessions.map((session) => (
							<IdleSessionRow
								key={session._id}
								session={session}
								deleting={deletingSessionId === session._id}
								onCopyTranscript={() => onFetchTranscript(session._id)}
								onDelete={() =>
									onRequestDelete({
										id: session._id,
										title: session.title,
									})
								}
							/>
						))}
					</div>
					<p className="font-mono text-[11px] text-muted-foreground">
						··· holds share link, copy transcript and delete.
					</p>
				</>
			)}
		</div>
	);
}

function DashboardSessionsList({
	sessions,
	searchQuery,
	onSearchQueryChange,
	deletingSessionId,
	onFetchTranscript,
	onRequestDelete,
}: {
	sessions: readonly DashboardSession[] | null | undefined;
	searchQuery: string;
	onSearchQueryChange: (value: string) => void;
	deletingSessionId: Id<"sessions"> | null;
	onFetchTranscript: (sessionId: Id<"sessions">) => Promise<string>;
	onRequestDelete: (session: { id: Id<"sessions">; title: string }) => void;
}) {
	if (sessions === undefined) return <SessionGridSkeleton />;

	if (sessions === null) return null;

	if (sessions.length === 0) return <DashboardEmptyState />;

	const { liveSessions, allIdleSessions, filteredIdleSessions } =
		partitionDashboardSessions(sessions, searchQuery);

	return (
		<>
			{liveSessions.length > 0 ? (
				<div className="space-y-4">
					{liveSessions.map((session) => (
						<LiveLaunchpad key={session._id} session={session} />
					))}
				</div>
			) : null}

			{allIdleSessions.length > 0 ? (
				<IdleSessionsSection
					filteredIdleSessions={filteredIdleSessions}
					searchQuery={searchQuery}
					onSearchQueryChange={onSearchQueryChange}
					deletingSessionId={deletingSessionId}
					onFetchTranscript={onFetchTranscript}
					onRequestDelete={onRequestDelete}
				/>
			) : null}
		</>
	);
}

export function DashboardView({
	sessions,
	onChangePassword,
	onSignOut,
	onDeleteSession,
	onFetchTranscript,
	onNavigateToBroadcast,
}: {
	sessions: readonly DashboardSession[] | null | undefined;
	onChangePassword: (args: {
		currentPassword: string;
		newPassword: string;
	}) => Promise<void>;
	onSignOut: () => void;
	onDeleteSession: (sessionId: Id<"sessions">) => Promise<void>;
	onFetchTranscript: (sessionId: Id<"sessions">) => Promise<string>;
	onNavigateToBroadcast: (slug: string) => void;
}) {
	const [passwordOpen, setPasswordOpen] = useState(false);

	const [sessionToDelete, setSessionToDelete] = useState<{
		id: Id<"sessions">;
		title: string;
	} | null>(null);

	const [deletingSessionId, setDeletingSessionId] =
		useState<Id<"sessions"> | null>(null);

	const [searchQuery, setSearchQuery] = useState("");

	// Kept separate from shareOpen so the dialog content survives its close animation.
	const [createdSlug, setCreatedSlug] = useState<string | null>(null);
	const [shareOpen, setShareOpen] = useState(false);

	const showShare = (slug: string) => {
		setCreatedSlug(slug);
		setShareOpen(true);
	};

	const confirmDelete = async () => {
		if (!sessionToDelete) return;

		setDeletingSessionId(sessionToDelete.id);

		try {
			await onDeleteSession(sessionToDelete.id);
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

	return (
		<OperatorChrome>
			<header data-hardware-bar className="sticky top-0 z-20 px-4 py-3 md:px-8">
				<div className="mx-auto flex max-w-[960px] items-center justify-between gap-4">
					<EchoWordmark size="title" />
					<div className="flex shrink-0 items-center gap-2">
						<CreateEventLauncher onCreated={showShare} />
						<DashboardAccountMenu
							onOpenChangePassword={() => setPasswordOpen(true)}
							onSignOut={onSignOut}
						/>
					</div>
				</div>
			</header>

			<main className="p-4 md:p-8">
				<div className="mx-auto max-w-[960px] space-y-8">
					<section className="min-w-0 space-y-8">
						<DashboardSessionsList
							sessions={sessions}
							searchQuery={searchQuery}
							onSearchQueryChange={setSearchQuery}
							deletingSessionId={deletingSessionId}
							onFetchTranscript={onFetchTranscript}
							onRequestDelete={setSessionToDelete}
						/>
					</section>
				</div>

				<Dialog open={passwordOpen} onOpenChange={setPasswordOpen}>
					<DialogContent width="sm">
						<DialogHeader>
							<DialogTitle>Change password</DialogTitle>
						</DialogHeader>
						{passwordOpen ? (
							<Suspense fallback={null}>
								<LazyChangePasswordForm
									onChangePassword={onChangePassword}
									onDone={() => {
										setPasswordOpen(false);
										toast.success("Password updated");
									}}
								/>
							</Suspense>
						) : null}
					</DialogContent>
				</Dialog>

				{createdSlug ? (
					<Suspense fallback={null}>
						<LazyShareAudienceDialog
							slug={createdSlug}
							open={shareOpen}
							onOpenChange={setShareOpen}
							onContinue={() => {
								setShareOpen(false);
								onNavigateToBroadcast(createdSlug);
							}}
						/>
					</Suspense>
				) : null}

				<ConfirmDialog
					open={sessionToDelete !== null}
					onOpenChange={(open) => {
						if (!open && deletingSessionId === null) {
							setSessionToDelete(null);
						}
					}}
					title="Delete event"
					description={
						sessionToDelete
							? `This deletes "${sessionToDelete.title}" and all captions. You can't undo this.`
							: "You can't undo this."
					}
					cancelLabel="Cancel"
					confirmLabel={deletingSessionId ? "Deleting…" : "Delete"}
					disabled={deletingSessionId !== null}
					preventCloseOnConfirm
					onConfirm={() => void confirmDelete()}
				/>
			</main>
		</OperatorChrome>
	);
}

export function Dashboard() {
	const { changePassword, signOut } = useOperatorSessionActions();
	const convex = useConvex();
	const sessions = useQuery(api.sessions.listMine);
	const deleteSession = useMutation(api.sessions.deleteSession);
	const navigate = useNavigate();

	return (
		<DashboardView
			sessions={sessions}
			onChangePassword={changePassword}
			onSignOut={() => void signOut()}
			onDeleteSession={async (sessionId) => {
				await deleteSession({ sessionId });
			}}
			onFetchTranscript={(sessionId) =>
				convex.query(api.segments.transcriptText, { sessionId })
			}
			onNavigateToBroadcast={(slug) => {
				void navigate({
					to: "/broadcast/$slug",
					params: { slug },
				});
			}}
		/>
	);
}
