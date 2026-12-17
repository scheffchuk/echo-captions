import { Pencil } from "lucide-react";
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/utils";

function focusAndSelectInput(el: HTMLInputElement | null) {
	if (!el) return;
	el.focus();
	el.select();
}

function EditableTitleField({
	title,
	editing,
	disabled,
	compact,
	onStart,
	onCancel,
	onCommit,
}: {
	title: string;
	editing: boolean;
	disabled: boolean;
	compact: boolean;
	onStart: () => void;
	onCancel: () => void;
	onCommit: (next: string) => void;
}) {
	const [draft, setDraft] = useState(title);

	const titleClass = compact
		? "font-sans text-xl font-semibold tracking-tight"
		: "font-sans text-display font-semibold leading-tight";

	const handleStart = () => {
		if (disabled) return;
		setDraft(title);
		onStart();
	};

	const commit = () => {
		const nextTitle = draft.trim() || "Untitled";
		onCommit(nextTitle);
	};

	if (editing) {
		return (
			<input
				ref={focusAndSelectInput}
				type="text"
				value={draft}
				onChange={(e) => setDraft(e.target.value)}
				onBlur={commit}
				onKeyDown={(e) => {
					if (e.key === "Enter") {
						e.preventDefault();
						commit();
					} else if (e.key === "Escape") {
						onCancel();
					}
				}}
				disabled={disabled}
				className={cn(
					titleClass,
					"w-full border-b border-border bg-transparent outline-none",
				)}
				aria-label="Session title"
			/>
		);
	}

	return (
		<h1 className={cn(titleClass, "mb-0")}>
			<button
				type="button"
				onClick={handleStart}
				disabled={disabled}
				className={cn(
					"group flex w-fit max-w-full items-center gap-2 border-b border-transparent text-left transition-colors",
					disabled
						? "cursor-default"
						: "cursor-pointer hover:border-border hover:text-muted-foreground",
				)}
			>
				<span className="truncate">{title.trim() || "Untitled"}</span>
				{!disabled ? (
					<Pencil
						className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
						aria-hidden
					/>
				) : null}
			</button>
		</h1>
	);
}

function EditableDescriptionField({
	description,
	editing,
	disabled,
	compact,
	onStart,
	onCancel,
	onCommit,
}: {
	description: string;
	editing: boolean;
	disabled: boolean;
	compact: boolean;
	onStart: () => void;
	onCancel: () => void;
	onCommit: (next: string) => void;
}) {
	const [draft, setDraft] = useState(description);

	const handleStart = () => {
		if (disabled) return;
		setDraft(description);
		onStart();
	};

	const commit = () => {
		onCommit(draft.trim());
	};

	if (editing) {
		return (
			<input
				ref={focusAndSelectInput}
				type="text"
				value={draft}
				onChange={(e) => setDraft(e.target.value)}
				onBlur={commit}
				onKeyDown={(e) => {
					if (e.key === "Enter") {
						e.preventDefault();
						commit();
					} else if (e.key === "Escape") {
						onCancel();
					}
				}}
				disabled={disabled}
				aria-label="Session description"
				className={cn(
					"block w-full border-b border-border bg-transparent p-0 leading-normal text-muted-foreground outline-none",
					compact ? "text-sm" : "text-base",
				)}
			/>
		);
	}

	return (
		<button
			type="button"
			onClick={handleStart}
			disabled={disabled}
			className={cn(
				"w-fit max-w-full text-left leading-normal text-muted-foreground",
				compact ? "text-sm" : "text-base",
				disabled
					? "cursor-default"
					: "cursor-pointer border-b border-transparent transition-colors hover:border-border hover:text-foreground",
			)}
		>
			{description.trim() || "Add a description"}
		</button>
	);
}

export function EditableHeader({
	title,
	description,
	onTitleChange,
	onDescriptionChange,
	disabled = false,
	compact = false,
	actions,
}: {
	title: string;
	description?: string;
	onTitleChange?: (title: string) => void;
	onDescriptionChange?: (description: string) => void;
	disabled?: boolean;
	compact?: boolean;
	actions?: ReactNode;
}) {
	const [editingField, setEditingField] = useState<
		"title" | "description" | null
	>(null);

	const currentDescription = description ?? "";

	return (
		<div className={cn(compact ? "space-y-1" : "space-y-2", "normal-case")}>
			<EditableTitleField
				title={title}
				editing={editingField === "title"}
				disabled={disabled}
				compact={compact}
				onStart={() => setEditingField("title")}
				onCancel={() => setEditingField(null)}
				onCommit={(nextTitle) => {
					setEditingField(null);

					if (nextTitle !== title) {
						onTitleChange?.(nextTitle);
					}
				}}
			/>
			{onDescriptionChange ? (
				<EditableDescriptionField
					description={currentDescription}
					editing={editingField === "description"}
					disabled={disabled}
					compact={compact}
					onStart={() => setEditingField("description")}
					onCancel={() => setEditingField(null)}
					onCommit={(nextDescription) => {
						setEditingField(null);

						if (nextDescription !== currentDescription) {
							onDescriptionChange(nextDescription);
						}
					}}
				/>
			) : null}
			{actions ? (
				<div className="mt-4 flex flex-wrap items-end justify-end gap-2">
					{actions}
				</div>
			) : null}
		</div>
	);
}
