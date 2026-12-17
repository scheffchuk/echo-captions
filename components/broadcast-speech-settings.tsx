import {
	SegmentedControl,
	SegmentedControlIndicator,
	SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Switch as SdkSwitch, SwitchThumb } from "@ui-sdk/react/switch";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { getPublicConvexError } from "@/lib/expected-errors";
import { haptic } from "@/lib/haptics";
import {
	MAX_KEYTERM_LIBRARY_TERM_CHARS,
	MAX_KEYTERM_LIBRARY_TERMS,
	parseAndValidateKeytermLibrary,
} from "@/shared/keyterms";
import {
	MAX_TRANSCRIPT_EDIT_CHARS,
	type PartialSessionSpeechConfig,
	resolveSessionSpeechConfig,
	type SessionSpeechConfig,
	type SpeechCommitStrategy,
	type SpeechEntityCategory,
	type SpeechEntityRedactionMode,
} from "@/shared/speechConfig";

const ENTITY_CATEGORY_LABELS: Record<SpeechEntityCategory, string> = {
	off: "Off",
	pii: "Personal info (PII)",
	phi: "Health info (PHI)",
	pci: "Payment info (PCI)",
	all: "All entity types",
};

const ENTITY_CATEGORIES: readonly SpeechEntityCategory[] = [
	"off",
	"pii",
	"phi",
	"pci",
	"all",
];

const REDACTION_MODE_LABELS: Record<SpeechEntityRedactionMode, string> = {
	enumerated_entity_type: "Numbered tags ([NAME_1])",
	entity_type: "Category tags ([NAME])",
	redacted: "Generic ([REDACTED])",
};

const REDACTION_MODES: readonly SpeechEntityRedactionMode[] = [
	"enumerated_entity_type",
	"entity_type",
	"redacted",
];

const COMMIT_OPTIONS: ReadonlyArray<{
	value: SpeechCommitStrategy;
	label: string;
}> = [
	{ value: "turn_prediction", label: "Turn prediction" },
	{ value: "vad", label: "Silence (VAD)" },
];

function configsEqual(a: SessionSpeechConfig, b: SessionSpeechConfig): boolean {
	return (
		a.commitStrategy === b.commitStrategy &&
		a.multilangMode === b.multilangMode &&
		a.diarize === b.diarize &&
		a.inferSpeakerNames === b.inferSpeakerNames &&
		a.filterBackgroundAudio === b.filterBackgroundAudio &&
		a.noVerbatim === b.noVerbatim &&
		a.entityDetection === b.entityDetection &&
		a.entityRedaction === b.entityRedaction &&
		a.entityRedactionMode === b.entityRedactionMode &&
		a.transcriptEdit === b.transcriptEdit
	);
}

function isEntityCategory(value: string): value is SpeechEntityCategory {
	return (
		value === "off" ||
		value === "pii" ||
		value === "phi" ||
		value === "pci" ||
		value === "all"
	);
}

function isRedactionMode(value: string): value is SpeechEntityRedactionMode {
	return (
		value === "enumerated_entity_type" ||
		value === "entity_type" ||
		value === "redacted"
	);
}

function SettingsSwitchRow({
	label,
	description,
	checked,
	disabled,
	onCheckedChange,
}: {
	label: string;
	description?: string;
	checked: boolean;
	disabled?: boolean;
	onCheckedChange: (checked: boolean) => void;
}) {
	const id = useId();

	return (
		<div className="flex items-start justify-between gap-4">
			<label
				htmlFor={id}
				className={
					disabled ? "space-y-0.5 opacity-60" : "cursor-pointer space-y-0.5"
				}
			>
				<span className="block font-sans text-sm font-medium text-foreground">
					{label}
				</span>
				{description ? (
					<span className="block font-sans text-xs text-muted-foreground text-pretty">
						{description}
					</span>
				) : null}
			</label>
			<SdkSwitch
				id={id}
				data-kit="switch"
				checked={checked}
				disabled={disabled}
				onCheckedChange={(next) => {
					if (disabled) return;

					if (next !== checked) haptic("medium");
					onCheckedChange(next);
				}}
			>
				<SwitchThumb data-kit="switch-thumb" />
			</SdkSwitch>
		</div>
	);
}

export function BroadcastSpeechSettingsDialog({
	sessionId,
	initialConfig,
	glossaryKeytermCount,
	isLive,
	open,
	onOpenChange,
}: {
	sessionId: Id<"sessions">;
	initialConfig: PartialSessionSpeechConfig | undefined;
	glossaryKeytermCount: number;
	isLive: boolean;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const keytermLibrary = useQuery(
		api.sessions.getKeytermLibrary,
		open ? { sessionId } : "skip",
	);

	const updateSpeechConfig = useMutation(api.sessions.updateSpeechConfig);
	const updateKeytermLibrary = useMutation(api.sessions.updateKeytermLibrary);

	return (
		<BroadcastSpeechSettingsDialogView
			initialConfig={initialConfig}
			initialLibraryText={keytermLibrary?.termsText ?? ""}
			libraryLoaded={keytermLibrary !== undefined}
			glossaryKeytermCount={glossaryKeytermCount}
			isLive={isLive}
			open={open}
			onOpenChange={onOpenChange}
			onSave={async (nextConfig, nextLibraryText, saveLibrary) => {
				await updateSpeechConfig({
					sessionId,
					speechConfig: nextConfig,
				});

				if (saveLibrary) {
					await updateKeytermLibrary({
						sessionId,
						termsText: nextLibraryText,
					});
				}
			}}
		/>
	);
}

function CommitStrategySection({
	commitStrategy,
	disabled,
	onChange,
}: {
	commitStrategy: SessionSpeechConfig["commitStrategy"];
	disabled: boolean;
	onChange: (next: SessionSpeechConfig["commitStrategy"]) => void;
}) {
	return (
		<section className="space-y-2.5">
			<p data-kit="label" className="text-muted-foreground">
				Commit strategy
			</p>
			<SegmentedControl
				data-kit="segmented"
				aria-label="Commit strategy"
				value={commitStrategy}
				onValueChange={(next) => {
					if (disabled || (next !== "turn_prediction" && next !== "vad")) {
						return;
					}

					haptic("selection");
					onChange(next);
				}}
			>
				<SegmentedControlIndicator data-kit="segmented-indicator" />
				{COMMIT_OPTIONS.map((option) => (
					<SegmentedControlItem
						key={option.value}
						value={option.value}
						data-kit="segment"
						disabled={disabled}
					>
						{option.label}
					</SegmentedControlItem>
				))}
			</SegmentedControl>
			<p className="font-sans text-xs text-muted-foreground text-pretty">
				{commitStrategy === "turn_prediction"
					? "Commits when the speaker finishes a thought, avoiding mid-sentence cutoffs during pauses."
					: "Commits quickly after short silence pauses."}
			</p>
		</section>
	);
}

function AudioBehaviorSection({
	draft,
	normalizedDraft,
	hasEntityRedaction,
	disabled,
	onUpdateDraft,
}: {
	draft: SessionSpeechConfig;
	normalizedDraft: SessionSpeechConfig;
	hasEntityRedaction: boolean;
	disabled: boolean;
	onUpdateDraft: (
		updater: (current: SessionSpeechConfig) => SessionSpeechConfig,
	) => void;
}) {
	return (
		<section className="space-y-4">
			<p data-kit="label" className="text-muted-foreground">
				Language, speakers &amp; audio
			</p>

			<SettingsSwitchRow
				label="Multilingual mode"
				description="Transcribe mid-sentence language switches in each language's own script."
				checked={draft.multilangMode}
				disabled={disabled}
				onCheckedChange={(checked) =>
					onUpdateDraft((current) => ({ ...current, multilangMode: checked }))
				}
			/>

			<SettingsSwitchRow
				label="Identify speakers"
				description={
					draft.filterBackgroundAudio
						? "Unavailable while background audio filtering is enabled."
						: "Label who is speaking in real time without delaying captions."
				}
				checked={normalizedDraft.diarize}
				disabled={disabled || draft.filterBackgroundAudio}
				onCheckedChange={(checked) =>
					onUpdateDraft((current) => ({
						...current,
						diarize: checked,
						inferSpeakerNames: checked ? current.inferSpeakerNames : false,
					}))
				}
			/>

			<SettingsSwitchRow
				label="Infer speaker names"
				description={
					hasEntityRedaction
						? "Unavailable while entity redaction is enabled."
						: "Name speakers automatically from introductions and conversation."
				}
				checked={normalizedDraft.inferSpeakerNames}
				disabled={disabled || !normalizedDraft.diarize || hasEntityRedaction}
				onCheckedChange={(checked) =>
					onUpdateDraft((current) => ({
						...current,
						inferSpeakerNames: checked,
					}))
				}
			/>

			<SettingsSwitchRow
				label="Filter background audio"
				description="Ignore nearby conversations and room chatter. Turns off speaker labels and word timestamps."
				checked={draft.filterBackgroundAudio}
				disabled={disabled}
				onCheckedChange={(checked) =>
					onUpdateDraft((current) => ({
						...current,
						filterBackgroundAudio: checked,
						diarize: checked ? false : current.diarize,
						inferSpeakerNames: checked ? false : current.inferSpeakerNames,
					}))
				}
			/>

			<SettingsSwitchRow
				label="Clean disfluencies"
				description="Remove filler words and false starts (no-verbatim mode)."
				checked={draft.noVerbatim}
				disabled={disabled}
				onCheckedChange={(checked) =>
					onUpdateDraft((current) => ({ ...current, noVerbatim: checked }))
				}
			/>
		</section>
	);
}

function VocabularyLibrarySection({
	libraryText,
	parsedLibrary,
	libraryLoaded,
	glossaryKeytermCount,
	disabled,
	onChange,
}: {
	libraryText: string;
	parsedLibrary: ReturnType<typeof parseAndValidateKeytermLibrary>;
	libraryLoaded: boolean;
	glossaryKeytermCount: number;
	disabled: boolean;
	onChange: (next: string) => void;
}) {
	return (
		<section className="space-y-2.5">
			<div className="flex items-center justify-between gap-2">
				<p data-kit="label" className="text-muted-foreground">
					Vocabulary library
				</p>
				<span className="font-mono text-[11px] text-muted-foreground">
					{parsedLibrary.ok
						? `${parsedLibrary.terms.length.toLocaleString()} / ${MAX_KEYTERM_LIBRARY_TERMS.toLocaleString()}`
						: "invalid"}
				</span>
			</div>
			<Field>
				<FieldLabel htmlFor="speech-keyterm-library" className="sr-only">
					Vocabulary library
				</FieldLabel>
				<Textarea
					id="speech-keyterm-library"
					rows={4}
					disabled={disabled || !libraryLoaded}
					placeholder={
						"One term per line (names, acronyms, domain vocabulary)\nUp to 10,000 terms, max 50 characters each"
					}
					value={libraryText}
					onChange={(event) => onChange(event.target.value)}
				/>
				{!parsedLibrary.ok ? (
					<FieldError>{parsedLibrary.message}</FieldError>
				) : null}
			</Field>
			<p className="font-sans text-xs text-muted-foreground text-pretty">
				{glossaryKeytermCount > 0
					? `${glossaryKeytermCount} glossary ${glossaryKeytermCount === 1 ? "term is" : "terms are"} also prompted automatically and update live during a broadcast.`
					: `Up to ${MAX_KEYTERM_LIBRARY_TERMS.toLocaleString()} domain terms (max ${MAX_KEYTERM_LIBRARY_TERM_CHARS} chars each). Glossary terms are also prompted automatically.`}
			</p>
		</section>
	);
}

function PrivacyAndEditingSection({
	draft,
	normalizedDraft,
	hasTranscriptEdit,
	hasEntityRedaction,
	transcriptEditLength,
	transcriptEditTooLong,
	disabled,
	onUpdateDraft,
}: {
	draft: SessionSpeechConfig;
	normalizedDraft: SessionSpeechConfig;
	hasTranscriptEdit: boolean;
	hasEntityRedaction: boolean;
	transcriptEditLength: number;
	transcriptEditTooLong: boolean;
	disabled: boolean;
	onUpdateDraft: (
		updater: (current: SessionSpeechConfig) => SessionSpeechConfig,
	) => void;
}) {
	return (
		<section className="space-y-4">
			<p data-kit="label" className="text-muted-foreground">
				Privacy &amp; editing
			</p>

			<div className="grid gap-3 sm:grid-cols-2">
				<Field>
					<FieldLabel htmlFor="speech-entity-redaction">
						Redact sensitive info
					</FieldLabel>
					<Select
						value={normalizedDraft.entityRedaction}
						disabled={disabled || hasTranscriptEdit}
						onValueChange={(next) => {
							if (!next || !isEntityCategory(next)) return;
							onUpdateDraft((current) => ({
								...current,
								entityRedaction: next,
								inferSpeakerNames:
									next !== "off" ? false : current.inferSpeakerNames,
							}));
						}}
					>
						<SelectTrigger id="speech-entity-redaction" className="w-full">
							<SelectValue>
								{ENTITY_CATEGORY_LABELS[normalizedDraft.entityRedaction]}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{ENTITY_CATEGORIES.map((category) => (
								<SelectItem key={category} value={category}>
									{ENTITY_CATEGORY_LABELS[category]}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>

				<Field>
					<FieldLabel htmlFor="speech-entity-detection">
						Detect entities
					</FieldLabel>
					<Select
						value={normalizedDraft.entityDetection}
						disabled={disabled || hasTranscriptEdit}
						onValueChange={(next) => {
							if (!next || !isEntityCategory(next)) return;
							onUpdateDraft((current) => ({
								...current,
								entityDetection: next,
							}));
						}}
					>
						<SelectTrigger id="speech-entity-detection" className="w-full">
							<SelectValue>
								{ENTITY_CATEGORY_LABELS[normalizedDraft.entityDetection]}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{ENTITY_CATEGORIES.map((category) => (
								<SelectItem key={category} value={category}>
									{ENTITY_CATEGORY_LABELS[category]}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
			</div>

			{hasEntityRedaction ? (
				<Field>
					<FieldLabel htmlFor="speech-redaction-mode">
						Redaction marker style
					</FieldLabel>
					<Select
						value={normalizedDraft.entityRedactionMode}
						disabled={disabled}
						onValueChange={(next) => {
							if (!next || !isRedactionMode(next)) return;
							onUpdateDraft((current) => ({
								...current,
								entityRedactionMode: next,
							}));
						}}
					>
						<SelectTrigger id="speech-redaction-mode" className="w-full">
							<SelectValue>
								{REDACTION_MODE_LABELS[normalizedDraft.entityRedactionMode]}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{REDACTION_MODES.map((mode) => (
								<SelectItem key={mode} value={mode}>
									{REDACTION_MODE_LABELS[mode]}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
			) : null}

			<Field>
				<div className="flex items-center justify-between gap-2">
					<FieldLabel htmlFor="speech-transcript-edit">
						Transcript editing instruction
					</FieldLabel>
					<span className="font-mono text-[11px] text-muted-foreground">
						{transcriptEditLength} / {MAX_TRANSCRIPT_EDIT_CHARS}
					</span>
				</div>
				<Textarea
					id="speech-transcript-edit"
					rows={2}
					disabled={disabled}
					placeholder="Optional, e.g. Write all dates in ISO 8601 format (YYYY-MM-DD)"
					value={draft.transcriptEdit}
					onChange={(event) =>
						onUpdateDraft((current) => ({
							...current,
							transcriptEdit: event.target.value,
						}))
					}
				/>
				{transcriptEditTooLong ? (
					<FieldError>
						Instruction must be {MAX_TRANSCRIPT_EDIT_CHARS} characters or fewer.
					</FieldError>
				) : null}
				<p className="font-sans text-xs text-muted-foreground text-pretty">
					Applies a natural-language edit to each committed caption. Cannot be
					combined with entity detection or redaction.
				</p>
			</Field>
		</section>
	);
}

export function BroadcastSpeechSettingsDialogView({
	initialConfig,
	initialLibraryText,
	libraryLoaded,
	glossaryKeytermCount,
	isLive,
	open,
	onOpenChange,
	onSave,
}: {
	initialConfig: PartialSessionSpeechConfig | undefined;
	initialLibraryText: string;
	libraryLoaded: boolean;
	glossaryKeytermCount: number;
	isLive: boolean;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSave: (
		config: SessionSpeechConfig,
		libraryText: string,
		libraryChanged: boolean,
	) => Promise<void>;
}) {
	const savedConfig = useMemo(
		() => resolveSessionSpeechConfig(initialConfig),
		[initialConfig],
	);

	const [draft, setDraft] = useState<SessionSpeechConfig>(savedConfig);
	const [libraryText, setLibraryText] = useState(initialLibraryText);
	const [saving, setSaving] = useState(false);
	const wasOpenRef = useRef(false);
	const libraryHydratedRef = useRef(false);

	useEffect(() => {
		if (!open) {
			wasOpenRef.current = false;
			libraryHydratedRef.current = false;

			return;
		}

		if (!wasOpenRef.current) {
			setDraft(savedConfig);
			wasOpenRef.current = true;
		}

		if (libraryLoaded && !libraryHydratedRef.current) {
			setLibraryText(initialLibraryText);
			libraryHydratedRef.current = true;
		}
	}, [open, savedConfig, libraryLoaded, initialLibraryText]);

	const parsedLibrary = useMemo(
		() => parseAndValidateKeytermLibrary(libraryText),
		[libraryText],
	);

	const normalizedDraft = useMemo(
		() => resolveSessionSpeechConfig(draft),
		[draft],
	);

	const configDirty = !configsEqual(normalizedDraft, savedConfig);

	const libraryDirty =
		libraryHydratedRef.current &&
		(parsedLibrary.ok
			? parsedLibrary.normalizedText !== initialLibraryText
			: true);

	const isDirty = configDirty || libraryDirty;
	const hasTranscriptEdit = normalizedDraft.transcriptEdit.length > 0;
	const hasEntityRedaction = normalizedDraft.entityRedaction !== "off";
	const transcriptEditLength = Array.from(draft.transcriptEdit).length;

	const transcriptEditTooLong =
		transcriptEditLength > MAX_TRANSCRIPT_EDIT_CHARS;

	const canSave =
		!saving && !isLive && isDirty && parsedLibrary.ok && !transcriptEditTooLong;

	const handleSave = async () => {
		if (!canSave) return;
		setSaving(true);

		try {
			await onSave(normalizedDraft, libraryText, libraryDirty);
			toast.success("Speech settings saved");
			onOpenChange(false);
		} catch (error) {
			const failure = getPublicConvexError(
				error,
				"Couldn't save speech settings",
			);

			toast.error(failure.message);
		} finally {
			setSaving(false);
		}
	};

	const controlsDisabled = saving || isLive;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[88dvh] overflow-y-auto normal-case">
				<DialogHeader>
					<div className="flex items-center justify-between gap-2 pr-6">
						<DialogTitle>Speech recognition</DialogTitle>
						<Badge tone="neutral">Scribe v3 Live</Badge>
					</div>
					<DialogDescription>
						Multilingual speech recognition is on by default. Tune turn
						detection, speaker labels, vocabulary, and privacy. Changes apply on
						your next broadcast.
					</DialogDescription>
				</DialogHeader>

				{isLive ? (
					<Alert tone="info" title="Live broadcast in progress">
						Stop broadcasting to change recognition settings. Glossary edits
						still update keyterms live.
					</Alert>
				) : null}

				<div className="space-y-5">
					<CommitStrategySection
						commitStrategy={draft.commitStrategy}
						disabled={controlsDisabled}
						onChange={(commitStrategy) =>
							setDraft((current) => ({ ...current, commitStrategy }))
						}
					/>
					<Separator />
					<AudioBehaviorSection
						draft={draft}
						normalizedDraft={normalizedDraft}
						hasEntityRedaction={hasEntityRedaction}
						disabled={controlsDisabled}
						onUpdateDraft={setDraft}
					/>
					<Separator />
					<VocabularyLibrarySection
						libraryText={libraryText}
						parsedLibrary={parsedLibrary}
						libraryLoaded={libraryLoaded}
						glossaryKeytermCount={glossaryKeytermCount}
						disabled={controlsDisabled}
						onChange={setLibraryText}
					/>
					<Separator />
					<PrivacyAndEditingSection
						draft={draft}
						normalizedDraft={normalizedDraft}
						hasTranscriptEdit={hasTranscriptEdit}
						hasEntityRedaction={hasEntityRedaction}
						transcriptEditLength={transcriptEditLength}
						transcriptEditTooLong={transcriptEditTooLong}
						disabled={controlsDisabled}
						onUpdateDraft={setDraft}
					/>
				</div>

				<DialogFooter>
					<Button
						type="button"
						tone="secondary"
						size="sm"
						disabled={saving}
						onClick={() => onOpenChange(false)}
					>
						Close
					</Button>
					<Button
						type="button"
						tone="primary"
						size="sm"
						disabled={!canSave}
						onClick={() => void handleSave()}
					>
						{saving ? "Saving…" : "Save settings"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
