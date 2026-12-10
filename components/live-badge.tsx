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
