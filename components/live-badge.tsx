import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function LiveBadge({ className }: { className?: string }) {
	return (
		<Badge tone="danger" className={cn("shrink-0", className)}>
			LIVE
		</Badge>
	);
}

export function PausedBadge({ className }: { className?: string }) {
	return (
		<Badge tone="neutral" className={cn("shrink-0", className)}>
			Paused
		</Badge>
	);
}

export function ConnectingBadge({ className }: { className?: string }) {
	return (
		<Badge tone="warning" className={cn("shrink-0 gap-1.5", className)}>
			<Loader2 className="size-3 animate-spin" aria-hidden />
			Connecting
		</Badge>
	);
}
