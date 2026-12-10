import { Copy, Maximize2, QrCode } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LazyQRCode } from "@/components/lazy-qr-code";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { cn } from "@/lib/utils";
import { getViewerUrl } from "@/lib/viewer-url";

export function formatViewerUrlDisplay(url: string): string {
	return url.replace(/^https?:\/\//, "");
}

function useResolvedViewerUrl(slug: string): string {
	const [viewerUrl, setViewerUrl] = useState(`/view/${slug}`);

	useEffect(() => {
		setViewerUrl(getViewerUrl(slug));
	}, [slug]);

	return viewerUrl;
}

export function ProjectQrOverlay({
	open,
	onClose,
	viewerUrl,
	displayUrl,
	eventTitle,
}: {
	open: boolean;
	onClose: () => void;
	viewerUrl: string;
	displayUrl: string;
	eventTitle?: string;
}) {
	useEffect(() => {
		if (!open) return;

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				onClose();
			}
		};

		window.addEventListener("keydown", handleKeyDown);

		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [open, onClose]);

	if (!open || typeof document === "undefined") return null;

	return createPortal(
		<div
			role="dialog"
			aria-modal="true"
			aria-label={
				eventTitle
					? `Projected QR code for ${eventTitle}`
					: "Projected audience QR code"
			}
			data-project-qr-overlay
			onClick={onClose}
			onKeyDown={(event) => {
				if (
					event.key === "Escape" ||
					event.key === "Enter" ||
					event.key === " "
				) {
					event.preventDefault();
					onClose();
				}
			}}
			tabIndex={-1}
			className="fixed inset-0 z-80 flex cursor-pointer flex-col items-center justify-center gap-6 bg-[#fbfbf9] p-6 text-center text-[#141413] normal-case sm:p-10"
		>
			{eventTitle ? (
				<p className="max-w-2xl font-sans text-xl font-medium tracking-tight text-[#141413] sm:text-3xl">
					{eventTitle}
				</p>
			) : null}

			<div className="rounded-2xl border border-[#dad8d2] bg-white p-5 shadow-lg sm:p-7">
				<LazyQRCode value={viewerUrl} size={280} />
			</div>

			<p className="max-w-full break-all font-mono text-base font-medium tracking-tight text-[#141413] sm:text-2xl">
				{displayUrl}
			</p>

			<p className="font-mono text-xs text-[#64635e]">
				Tap anywhere or press Esc to close
			</p>
		</div>,
		document.body,
	);
}

export function SharePanel({
	slug,
	layout = "inline",
	showProjectQr = false,
	eventTitle,
	showAudienceHint = layout === "inline",
	className,
}: {
	slug: string;
	layout?: "inline" | "card";
	showProjectQr?: boolean;
	eventTitle?: string;
	showAudienceHint?: boolean;
	className?: string;
}) {
	const viewerUrl = useResolvedViewerUrl(slug);
	const displayUrl = formatViewerUrlDisplay(viewerUrl);
	const { state: copyState, copy } = useCopyToClipboard();
	const copied = copyState === "copied";
	const [projectOpen, setProjectOpen] = useState(false);

	const copyLink = () =>
		copy(
			() => viewerUrl,
			"Viewer link copied",
			"Couldn't copy link. Try again.",
		);

	if (layout === "card") {
		return (
			<section
				aria-label="Audience link"
				className={cn("flex flex-col gap-3 normal-case", className)}
			>
				<p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
					audience
				</p>
				<div className="flex flex-col items-center gap-3">
					<div className="rounded-xl border border-border/80 bg-white p-2.5 shadow-2xs">
						<LazyQRCode value={viewerUrl} size={120} />
					</div>
					<p
						title={viewerUrl}
						className="w-full truncate text-center font-mono text-[11px] font-medium text-foreground select-all"
					>
						{displayUrl}
					</p>
				</div>
				<div className="flex items-center gap-2">
					<Button
						type="button"
						tone="secondary"
						size="sm"
						className="flex-1"
						onClick={() => void copyLink()}
						aria-label={copied ? "Link copied" : "Copy viewer link"}
					>
						{copied ? (
							<Icon name="check" size={13} />
						) : (
							<Copy className="size-3.5" aria-hidden />
						)}
						{copied ? "copied" : "copy link"}
					</Button>
					{showProjectQr ? (
						<Button
							type="button"
							tone="secondary"
							size="sm"
							className="flex-1"
							onClick={() => setProjectOpen(true)}
							aria-label="Project QR code full screen"
						>
							<Maximize2 className="size-3.5" aria-hidden />
							project qr
						</Button>
					) : null}
				</div>
				<ProjectQrOverlay
					open={projectOpen}
					onClose={() => setProjectOpen(false)}
					viewerUrl={viewerUrl}
					displayUrl={displayUrl}
					eventTitle={eventTitle}
				/>
			</section>
		);
	}

	return (
		<section
			id="viewer-link-panel"
			aria-label="Audience link"
			className={cn("space-y-2.5 normal-case", className)}
		>
			<p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
				audience
			</p>
			<div className="flex items-start gap-3.5">
				<div className="shrink-0 rounded-lg border border-border/80 bg-white p-1.5 shadow-2xs">
					<LazyQRCode value={viewerUrl} size={80} />
				</div>
				<div className="flex min-w-0 flex-1 flex-col gap-2">
					<p
						title={viewerUrl}
						className="truncate font-mono text-[11px] font-medium text-foreground select-all"
					>
						{displayUrl}
					</p>
					<div className="flex flex-wrap items-center gap-2">
						<Button
							type="button"
							tone="secondary"
							size="sm"
							onClick={() => void copyLink()}
							aria-label={copied ? "Link copied" : "Copy viewer link"}
						>
							{copied ? (
								<Icon name="check" size={13} />
							) : (
								<Copy className="size-3.5" aria-hidden />
							)}
							{copied ? "copied" : "copy link"}
						</Button>
						{showProjectQr ? (
							<Button
								type="button"
								tone="secondary"
								size="sm"
								onClick={() => setProjectOpen(true)}
								aria-label="Project QR code full screen"
							>
								<Maximize2 className="size-3.5" aria-hidden />
								project qr
							</Button>
						) : null}
					</div>
					{showAudienceHint ? (
						<p className="font-sans text-xs leading-snug text-muted-foreground">
							Readers pick their own language.
						</p>
					) : null}
				</div>
			</div>
			<ProjectQrOverlay
				open={projectOpen}
				onClose={() => setProjectOpen(false)}
				viewerUrl={viewerUrl}
				displayUrl={displayUrl}
				eventTitle={eventTitle}
			/>
		</section>
	);
}

export function MobileAudienceRow({
	slug,
	onOpenQr,
}: {
	slug: string;
	onOpenQr: () => void;
}) {
	const viewerUrl = useResolvedViewerUrl(slug);
	const displayUrl = formatViewerUrlDisplay(viewerUrl);
	const { state: copyState, copy } = useCopyToClipboard();
	const copied = copyState === "copied";

	const copyLink = () =>
		copy(
			() => viewerUrl,
			"Viewer link copied",
			"Couldn't copy link. Try again.",
		);

	return (
		<div className="flex items-center justify-between gap-2 normal-case">
			<button
				type="button"
				onClick={() => void copyLink()}
				title={viewerUrl}
				aria-label={copied ? "Viewer link copied" : "Copy viewer link"}
				className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
			>
				<span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
					audience
				</span>
				<span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
					{displayUrl}
				</span>
				<span className="shrink-0 text-muted-foreground">
					{copied ? (
						<Icon name="check" size={13} />
					) : (
						<Copy className="size-3.5" aria-hidden />
					)}
				</span>
			</button>
			<Button
				type="button"
				tone="secondary"
				size="sm"
				onClick={onOpenQr}
				aria-label="Show viewer QR code"
			>
				<QrCode className="size-3.5" aria-hidden />
				qr
			</Button>
		</div>
	);
}
