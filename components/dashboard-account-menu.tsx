import { ChevronDown, KeyRound, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuItemIcon,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { onSoundChange, setSoundEnabled, soundEnabled } from "@/lib/sound";

export function DashboardAccountMenu({
	onOpenChangePassword,
	onSignOut,
}: {
	onOpenChangePassword: () => void;
	onSignOut: () => void;
}) {
	const [soundOn, setSoundOn] = useState(() => soundEnabled());

	useEffect(() => onSoundChange(setSoundOn), []);

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={<Button type="button" tone="secondary" size="sm" />}
			>
				Account
				<ChevronDown className="size-3.5 opacity-70" aria-hidden />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="min-w-44">
				<DropdownMenuCheckboxItem
					value="sound"
					checked={soundOn}
					closeOnSelect={false}
					onCheckedChange={(checked) => setSoundEnabled(checked)}
				>
					<span className="inline-flex items-center gap-2">
						<Icon name={soundOn ? "volume" : "volume-mute"} size={14} />
						<span>Sound</span>
					</span>
				</DropdownMenuCheckboxItem>
				<DropdownMenuItem onSelect={onOpenChangePassword}>
					<DropdownMenuItemIcon>
						<KeyRound className="size-3.5" aria-hidden />
					</DropdownMenuItemIcon>
					Change password
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuItem onSelect={onSignOut}>
					<DropdownMenuItemIcon>
						<LogOut className="size-3.5" aria-hidden />
					</DropdownMenuItemIcon>
					Sign out
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
