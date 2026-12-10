import { Copy, QrCode } from "lucide-react";
import { useEffect, useState } from "react";
import { LazyQRCode } from "@/components/lazy-qr-code";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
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

export function SharePanel({ slug }: { slug: string }) {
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
		<section
			id="viewer-link-panel"
			aria-label="Audience link"
			className="space-y-2.5 normal-case"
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
					<div>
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
					</div>
					<p className="font-sans text-xs leading-snug text-muted-foreground">
						Readers pick their own language.
					</p>
				</div>
			</div>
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
