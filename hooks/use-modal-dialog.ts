import { Predicate } from "effect";
import { type RefObject, useEffect, useEffectEvent } from "react";

export function useModalDialog(
	dialogRef: RefObject<HTMLDialogElement | null>,
	open: boolean,
	onClose: () => void,
) {
	const handleClose = useEffectEvent(onClose);

	useEffect(() => {
		const dialog = dialogRef.current;

		if (!dialog) return;

		if (open) {
			if (!dialog.open) {
				if (Predicate.isFunction(dialog.showModal)) {
					dialog.showModal();
				} else {
					dialog.setAttribute("open", "");
				}
			}

			const handleKeyDown = (event: KeyboardEvent) => {
				if (event.key === "Escape") {
					event.preventDefault();
					handleClose();
				}
			};

			const handleBackdropClick = (event: MouseEvent) => {
				if (event.target === dialog) {
					handleClose();
				}
			};

			window.addEventListener("keydown", handleKeyDown);
			dialog.addEventListener("click", handleBackdropClick);

			return () => {
				window.removeEventListener("keydown", handleKeyDown);
				dialog.removeEventListener("click", handleBackdropClick);
			};
		}

		if (dialog.open) {
			if (Predicate.isFunction(dialog.close)) {
				dialog.close();
			} else {
				dialog.removeAttribute("open");
			}
		}
	}, [dialogRef, open]);
}
