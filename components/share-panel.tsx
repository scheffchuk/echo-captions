import { Copy, QrCode } from "lucide-react";
import { useState } from "react";
import { LazyQRCode } from "@/components/lazy-qr-code";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getViewerUrl } from "@/lib/viewer-url";

export function SharePanel({ slug }: { slug: string }) {
	const [qrOpen, setQrOpen] = useState(false);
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
		<Card
			id="viewer-link-panel"
			title="Viewer link"
			action={
				<div className="flex shrink-0 gap-1.5">
					<Button
						tone="secondary"
						size="icon-sm"
						onClick={() => void copyLink()}
						aria-label={copied ? "Link copied" : "Copy viewer link"}
					>
						{copied ? (
							<Icon name="check" size={14} />
						) : (
							<Copy className="size-3.5" />
						)}
					</Button>
					<Popover presentation="auto" open={qrOpen} onOpenChange={setQrOpen}>
						<PopoverTrigger
							render={
								<Button
									tone="secondary"
									size="icon-sm"
									aria-label="Show QR code"
								/>
							}
						>
							<QrCode className="size-3.5" />
						</PopoverTrigger>
						<PopoverContent className="w-auto p-3">
							<PopoverTitle className="sr-only">Viewer QR code</PopoverTitle>
							<div className="flex justify-center rounded-md bg-white p-3">
								{qrOpen ? <LazyQRCode value={viewerUrl} size={160} /> : null}
							</div>
						</PopoverContent>
					</Popover>
				</div>
			}
		>
			<p className="truncate font-mono text-[11px] text-muted-foreground select-all">
				{viewerUrl}
			</p>
		</Card>
	);
}
