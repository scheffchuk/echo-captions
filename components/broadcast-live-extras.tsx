import { BookText, Copy, QrCode } from "lucide-react";
import { useState } from "react";
import { BroadcastGlossaryPanel } from "@/components/broadcast-glossary-panel";
import { LazyQRCode } from "@/components/lazy-qr-code";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Display } from "@/components/ui/display";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuItemIcon,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import type { Id } from "@/convex/_generated/dataModel";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getViewerUrl } from "@/lib/viewer-url";
import type { TranslationMapping } from "@/shared/translationMappings";

export function BroadcastLiveExtras({
	slug,
	sessionId,
	initialMappings,
	initialRevisionId,
	audienceCodes,
}: {
	slug: string;
	sessionId: Id<"sessions">;
	initialMappings: TranslationMapping[] | undefined;
	initialRevisionId: Id<"translationMappingRevisions"> | undefined;
	audienceCodes: string[];
}) {
	const [qrOpen, setQrOpen] = useState(false);
	const [glossaryOpen, setGlossaryOpen] = useState(false);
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
		<>
			<DropdownMenu presentation="auto">
				<DropdownMenuTrigger
					render={
						<Button
							tone="secondary"
							size="sm"
							aria-label="More session tools"
						/>
					}
				>
					<Icon name="more" size={14} />
					More
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuItem value="copy-link" onSelect={() => void copyLink()}>
						<DropdownMenuItemIcon>
							{copied ? (
								<Icon name="check" size={14} />
							) : (
								<Copy className="size-3.5" />
							)}
						</DropdownMenuItemIcon>
						{copied ? "Copied" : "Copy link"}
					</DropdownMenuItem>
					<DropdownMenuItem value="qr-code" onSelect={() => setQrOpen(true)}>
						<DropdownMenuItemIcon>
							<QrCode className="size-3.5" />
						</DropdownMenuItemIcon>
						QR code
					</DropdownMenuItem>
					<DropdownMenuItem
						value="glossary"
						onSelect={() => setGlossaryOpen(true)}
					>
						<DropdownMenuItemIcon>
							<BookText className="size-3.5" />
						</DropdownMenuItemIcon>
						Glossary
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>

			<Dialog open={qrOpen} onOpenChange={setQrOpen} presentation="auto">
				<DialogContent width="xs">
					<DialogHeader>
						<DialogTitle>Viewer QR code</DialogTitle>
						<DialogDescription>
							Audience can scan this to open captions.
						</DialogDescription>
					</DialogHeader>
					<Display aspect="auto" label="Scan to follow">
						<div className="flex justify-center bg-white p-5">
							{qrOpen ? <LazyQRCode value={viewerUrl} size={180} /> : null}
						</div>
					</Display>
				</DialogContent>
			</Dialog>

			<BroadcastGlossaryPanel
				sessionId={sessionId}
				initialMappings={initialMappings}
				initialRevisionId={initialRevisionId}
				audienceCodes={audienceCodes}
				trigger="none"
				open={glossaryOpen}
				onOpenChange={setGlossaryOpen}
			/>
		</>
	);
}
