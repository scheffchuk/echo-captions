import type { MouseEvent, ReactNode } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function ConfirmDialog({
	open,
	onOpenChange,
	title,
	description,
	cancelLabel,
	confirmLabel,
	confirmTone = "danger",
	disabled = false,
	preventCloseOnConfirm = false,
	onConfirm,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: ReactNode;
	description: ReactNode;
	cancelLabel: ReactNode;
	confirmLabel: ReactNode;
	confirmTone?: "primary" | "secondary" | "danger";
	disabled?: boolean;
	preventCloseOnConfirm?: boolean;
	onConfirm: () => void;
}) {
	const handleConfirmClick = (event: MouseEvent<HTMLButtonElement>) => {
		if (preventCloseOnConfirm) {
			event.preventDefault();
		}

		onConfirm();
	};

	return (
		<AlertDialog open={open} onOpenChange={onOpenChange}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{title}</AlertDialogTitle>
					<AlertDialogDescription>{description}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={disabled}>
						{cancelLabel}
					</AlertDialogCancel>
					<AlertDialogAction
						tone={confirmTone}
						disabled={disabled}
						onClick={handleConfirmClick}
					>
						{confirmLabel}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
