import { Copy } from "lucide-react";
import { LazyQRCode } from "@/components/lazy-qr-code";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Display } from "@/components/ui/display";
import { Icon } from "@/components/ui/icon";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getViewerUrl } from "@/lib/viewer-url";

export function ShareAudienceDialog({
	slug,
	open,
	onOpenChange,
	onContinue,
}: {
	slug: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onContinue: () => void;
}) {
	const viewerUrl = getViewerUrl(slug);
	const { state: copyState, copy } = useCopyToClipboard();
	const copied = copyState === "copied";

	const copyLink = () =>
		copy(
			() => viewerUrl,
			"Viewer link copied",
			"Couldn't copy link. Try again.",
		);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent width="sm">
				<DialogHeader>
					<DialogTitle>Share with audience</DialogTitle>
					<DialogDescription>
						Send this link or QR code so attendees can follow live captions.
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-4">
					<div className="flex min-w-0 items-center gap-2">
						<div
							data-kit="input"
							className="flex min-w-0 flex-1 items-center overflow-hidden px-3 font-mono text-xs select-all"
						>
							<span className="truncate">{viewerUrl}</span>
						</div>
						<Button
							tone="secondary"
							size="icon"
							onClick={() => void copyLink()}
							aria-label={copied ? "Link copied" : "Copy viewer link"}
						>
							{copied ? (
								<Icon name="check" size={14} />
							) : (
								<Copy className="size-4" />
							)}
						</Button>
					</div>
					<Display aspect="auto" label="Audience QR">
						<div className="flex items-center justify-center bg-white p-5">
							{open ? <LazyQRCode value={viewerUrl} size={180} /> : null}
						</div>
					</Display>
				</div>
				<DialogFooter>
					<Button tone="primary" onClick={onContinue}>
						Go to broadcast
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
