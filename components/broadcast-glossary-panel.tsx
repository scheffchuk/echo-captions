import { useMutation } from "convex/react";
import { BookText } from "lucide-react";
import { useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { TranslationMappingsField } from "@/components/translation-mappings-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { getPublicConvexError } from "@/lib/expected-errors";
import type { TranslationMapping } from "@/shared/translationMappings";
import {
	hydrateTranslationMappingDraft,
	isTranslationMappingDraftDirty,
	markTranslationMappingDraftConflict,
	projectTranslationMappingDraft,
	reconcileTranslationMappingDraft,
	type TranslationMappingDraft,
	type TranslationMappingIdFactory,
} from "@/src/lib/translationMappingDraft";

const browserIdFactory: TranslationMappingIdFactory = () => crypto.randomUUID();

type UpdateTranslationMappings = (args: {
	sessionId: Id<"sessions">;
	translationMappings: TranslationMapping[];
	expectedRevisionId: Id<"translationMappingRevisions"> | null;
}) => Promise<{
	revisionId: Id<"translationMappingRevisions"> | null;
	changed: boolean;
}>;

export function BroadcastGlossaryPanel({
	sessionId,
	initialMappings,
	initialRevisionId,
	audienceCodes,
	trigger = "card",
	open: openProp,
	onOpenChange: onOpenChangeProp,
}: {
	sessionId: Id<"sessions">;
	initialMappings: TranslationMapping[] | undefined;
	initialRevisionId: Id<"translationMappingRevisions"> | undefined;
	audienceCodes: string[];
	trigger?: "card" | "none";
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const updateTranslationMappings = useMutation(
		api.sessions.updateTranslationMappings,
	);

	return (
		<BroadcastGlossaryPanelView
			sessionId={sessionId}
			initialMappings={initialMappings}
			initialRevisionId={initialRevisionId}
			audienceCodes={audienceCodes}
			trigger={trigger}
			open={openProp}
			onOpenChange={onOpenChangeProp}
			updateTranslationMappings={updateTranslationMappings}
		/>
	);
}

export function BroadcastGlossaryPanelView({
	sessionId,
	initialMappings,
	initialRevisionId,
	audienceCodes,
	trigger = "card",
	open: openProp,
	onOpenChange: onOpenChangeProp,
	updateTranslationMappings,
}: {
	sessionId: Id<"sessions">;
	initialMappings: TranslationMapping[] | undefined;
	initialRevisionId: Id<"translationMappingRevisions"> | undefined;
	audienceCodes: string[];
	trigger?: "card" | "none";
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	updateTranslationMappings: UpdateTranslationMappings;
}) {
	const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
	const [discardOpen, setDiscardOpen] = useState(false);
	const [saving, setSaving] = useState(false);

	const isControlled = openProp !== undefined;
	const open = isControlled ? openProp : uncontrolledOpen;

	const setOpen = (next: boolean) => {
		if (!isControlled) setUncontrolledOpen(next);
		onOpenChangeProp?.(next);
	};

	const hydratedDraft = useMemo(() => {
		let index = 0;

		return hydrateTranslationMappingDraft(
			initialMappings,
			initialRevisionId ?? null,
			() => `${initialRevisionId ?? "base"}-${index++}`,
		);
	}, [initialMappings, initialRevisionId]);

	const [draft, setDraft] = useState<TranslationMappingDraft | null>(null);

	const activeDraft = useMemo(() => {
		if (!open || !draft) return hydratedDraft;
		let index = 0;

		return reconcileTranslationMappingDraft(
			draft,
			initialMappings,
			initialRevisionId ?? null,
			() => `${initialRevisionId ?? "base"}-${index++}`,
			audienceCodes,
		);
	}, [
		open,
		draft,
		hydratedDraft,
		initialMappings,
		initialRevisionId,
		audienceCodes,
	]);

	const projection = projectTranslationMappingDraft(activeDraft, audienceCodes);

	const issues = projection.ok ? [] : projection.issues;

	const isDirty = isTranslationMappingDraftDirty(
		activeDraft,
		audienceCodes,
		projection,
	);

	const conflict = activeDraft.conflict;

	const discardAndClose = () => {
		setDraft(null);
		setDiscardOpen(false);
		setOpen(false);
	};

	const handleOpenChange = (next: boolean) => {
		if (next) {
			setDraft(null);
			setOpen(true);

			return;
		}

		if (isDirty) {
			setDiscardOpen(true);

			return;
		}

		setDraft(null);
		setOpen(false);
	};

	const reload = () => {
		setDraft(null);
	};

	const save = async () => {
		const input = projection;

		if (!input.ok) {
			return;
		}

		setSaving(true);

		try {
			await updateTranslationMappings({
				sessionId,
				translationMappings: input.mappings,
				expectedRevisionId: activeDraft.baseRevisionId,
			});
			toast.success("Glossary saved");
			setDraft(null);
			setOpen(false);
		} catch (error) {
			const failure = getPublicConvexError(error, "Couldn't save glossary");

			if (failure.code === "mapping_revision_conflict") {
				setDraft(markTranslationMappingDraftConflict(activeDraft));
				toast.error("Glossary changed elsewhere. Reload it before saving.");

				return;
			}

			toast.error(failure.message);
		} finally {
			setSaving(false);
		}
	};

	const savedMappingCount = initialMappings?.length ?? 0;

	const termCountLabel =
		savedMappingCount === 0
			? "No terms yet"
			: `${savedMappingCount} term${savedMappingCount === 1 ? "" : "s"}`;

	const triggerNode =
		trigger === "none" ? null : (
			<Card
				title="Glossary"
				action={
					<DialogTrigger render={<Button tone="secondary" size="sm" />}>
						<BookText className="size-3.5" />
						Edit
					</DialogTrigger>
				}
			>
				<p className="font-mono text-xs text-muted-foreground">
					{termCountLabel}
				</p>
			</Card>
		);

	return (
		<>
			<Dialog
				open={open}
				dismissible={!isDirty}
				onDismissAttempt={() => setDiscardOpen(true)}
				onOpenChange={handleOpenChange}
			>
				{triggerNode}

				<DialogContent>
					<DialogHeader>
						<DialogTitle>Glossary</DialogTitle>
						<DialogDescription>
							Tell captions how to translate your terms. New lines use these
							after you save.
						</DialogDescription>
					</DialogHeader>

					{open ? (
						<TranslationMappingsField
							key={sessionId}
							mappings={activeDraft.rows}
							audienceCodes={audienceCodes}
							issues={issues}
							onChange={(rows) => setDraft({ ...activeDraft, rows })}
							disabled={saving}
							idFactory={browserIdFactory}
						/>
					) : null}
					{conflict ? (
						<Alert
							tone="danger"
							title="Revision conflict"
							action={
								<Button
									type="button"
									tone="secondary"
									size="sm"
									onClick={reload}
								>
									Reload glossary
								</Button>
							}
						>
							This glossary changed in another tab. Reload it to continue.
						</Alert>
					) : null}

					<DialogFooter>
						<Button
							type="button"
							tone="secondary"
							size="sm"
							disabled={saving}
							onClick={() => handleOpenChange(false)}
						>
							Cancel
						</Button>
						<Button
							type="button"
							tone="primary"
							size="sm"
							disabled={saving || !isDirty || conflict}
							onClick={() => void save()}
						>
							{saving ? "Saving…" : "Save glossary"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<ConfirmDialog
				open={discardOpen}
				onOpenChange={setDiscardOpen}
				title="Discard glossary changes?"
				description="You have unsaved terms. Closing discards them."
				cancelLabel="Keep editing"
				confirmLabel="Discard"
				onConfirm={discardAndClose}
			/>
		</>
	);
}
