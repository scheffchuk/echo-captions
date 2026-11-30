import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { onSoundChange, setSoundEnabled, soundEnabled } from "@/lib/sound";
import { cn } from "@/lib/utils";

export function SoundToggle({
	className,
	size = "icon-sm",
}: {
	className?: string;
	size?: "sm" | "icon" | "icon-sm";
}) {
	const [on, setOn] = useState(() => soundEnabled());

	useEffect(() => onSoundChange(setOn), []);

	return (
		<Button
			type="button"
			tone="secondary"
			size={size}
			className={cn(className)}
			onClick={() => setSoundEnabled(!on)}
			aria-pressed={on}
			aria-label={on ? "Mute interface sounds" : "Enable interface sounds"}
			title={on ? "Mute interface sounds" : "Enable interface sounds"}
		>
			<Icon name={on ? "volume" : "volume-mute"} size={14} />
			{size === "sm" ? (
				<span className="sr-only sm:not-sr-only">{on ? "Sound" : "Muted"}</span>
			) : null}
		</Button>
	);
}

export const ThemeToggle = SoundToggle;
