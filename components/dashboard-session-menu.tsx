import { Copy, Link2, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuItemIcon,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getViewerUrl } from "@/lib/viewer-url";

export function DashboardSessionMenu({
	slug,
	title,
	deleting,
	onCopyTranscript,
	onDelete,
}: {
	slug: string;
	title: string;
	deleting: boolean;
	onCopyTranscript: () => Promise<string>;
	onDelete: () => void;
}) {
	const link = useCopyToClipboard();
	const transcript = useCopyToClipboard();

	return (
		<div className="relative z-10 shrink-0">
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							type="button"
							tone="ghost"
							size="icon-sm"
							disabled={deleting}
							aria-label={`More actions for ${title}`}
						/>
					}
				>
					<MoreHorizontal className="size-4" aria-hidden />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="min-w-44">
					<DropdownMenuItem
						disabled={deleting || link.state === "copying"}
						onSelect={() => {
							void link.copy(
								() => getViewerUrl(slug),
								"Link copied",
								"Couldn't copy link. Try again.",
							);
						}}
					>
						<DropdownMenuItemIcon>
							<Link2 className="size-3.5" aria-hidden />
						</DropdownMenuItemIcon>
						Share link
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={deleting || transcript.state === "copying"}
						onSelect={() => {
							void transcript.copy(
								onCopyTranscript,
								"Copied",
								"Couldn't copy transcript. Try again.",
							);
						}}
					>
						<DropdownMenuItemIcon>
							<Copy className="size-3.5" aria-hidden />
						</DropdownMenuItemIcon>
						Copy transcript
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem
						variant="destructive"
						disabled={deleting}
						onSelect={onDelete}
					>
						<DropdownMenuItemIcon>
							<Icon name="trash" size={14} />
						</DropdownMenuItemIcon>
						Delete
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}
