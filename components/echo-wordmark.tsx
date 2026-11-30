import { cn } from "@/lib/utils";

export function EchoWordmark({
	className,
	subtitle,
	size = "display",
}: {
	className?: string;
	subtitle?: string;
	size?: "display" | "title";
}) {
	return (
		<div className={cn("space-y-1.5", className)}>
			<div className="flex items-center gap-2.5">
				<span data-power-led aria-hidden />
				<p
					className={cn(
						"font-mono uppercase tracking-[0.06em] text-foreground",
						size === "display" ? "text-3xl font-medium" : "text-lg font-medium",
					)}
				>
					Echo
				</p>
				<span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
					{"// SPEC-01"}
				</span>
			</div>
			{subtitle ? (
				<p className="max-w-md font-sans text-sm text-muted-foreground text-pretty">
					{subtitle}
				</p>
			) : null}
		</div>
	);
}
