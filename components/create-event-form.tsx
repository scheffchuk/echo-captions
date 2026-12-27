import { useForm } from "@tanstack/react-form";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { Predicate } from "effect";
import { useState } from "react";
import { LabelWithHint } from "@/components/label-with-hint";
import { TranslationMappingsField } from "@/components/translation-mappings-field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, type ButtonSize } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandItemText,
	CommandList,
} from "@/components/ui/command";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import { getPublicConvexError } from "@/lib/expected-errors";
import { getCommonLanguageName } from "@/lib/languages";
import { cn } from "@/lib/utils";
import { COMMON_LANGUAGES } from "@/shared/languages";
import {
	createTranslationMappingDraft,
	projectTranslationMappingDraft,
	type TranslationMappingDraftIssueCode,
	type TranslationMappingDraftRow,
} from "@/src/lib/translationMappingDraft";

type FormValues = {
	eventName: string;
	eventDescription: string;
	eventDate: Date | undefined;
	audienceLanguages: string[];
	translationMappings: TranslationMappingDraftRow[];
};

function validateEventName(value: string): string | undefined {
	return value.length === 0 ? "Event name is required" : undefined;
}

function validateAudienceLanguages(
	value: readonly string[],
): string | undefined {
	if (value.length < 1) return "Add at least one caption language";

	return undefined;
}

function validateCreateEventForm({
	value,
}: {
	value: FormValues;
}): SubmitError | undefined {
	const eventNameError = validateEventName(value.eventName);
	const audienceError = validateAudienceLanguages(value.audienceLanguages);

	if (!eventNameError && !audienceError) return undefined;

	const fields: Partial<Record<keyof FormValues, FormFieldMessage>> = {};

	if (eventNameError) fields.eventName = eventNameError;

	if (audienceError) fields.audienceLanguages = audienceError;

	return { fields };
}

const DEFAULT_FORM_VALUES: FormValues = {
	eventName: "",
	eventDescription: "",
	eventDate: undefined,
	audienceLanguages: ["en"],
	translationMappings: [],
};

class TranslationMappingInputError extends Error {}

function createSessionInput(values: FormValues) {
	const trimmedMappings = values.translationMappings.map((row) => ({
		id: row.id,
		term: row.term.trim(),
		targetLanguage: row.targetLanguage.trim(),
		translation: row.translation.trim(),
	}));

	const audienceCodes = Array.from(new Set(values.audienceLanguages));

	const mappingInput = projectTranslationMappingDraft(
		createTranslationMappingDraft({ rows: trimmedMappings }),
		audienceCodes,
	);

	if (!mappingInput.ok) {
		throw new TranslationMappingInputError(
			mappingInput.issues.map(mappingIssueMessage).join(" "),
		);
	}

	const eventDescription = values.eventDescription.trim();

	return {
		title: values.eventName.trim() || "Untitled",
		description: eventDescription || undefined,
		eventDate: values.eventDate?.getTime(),
		audienceLanguages: audienceCodes,
		translationMappings: mappingInput.mappings,
	};
}

function mappingIssueMessage(issue: {
	code: TranslationMappingDraftIssueCode;
}): string {
	switch (issue.code) {
		case "incomplete_row":
			return "Complete each translation mapping or remove the row.";
		case "invalid_audience_language":
			return "Choose an Audience language for each translation mapping.";
		case "duplicate_mapping":
			return "Each term can have only one mapping per language.";
		case "term_too_long":
			return "Mapping terms must be 200 Unicode characters or fewer.";
		case "translation_too_long":
			return "Mapping replacements must be 200 Unicode characters or fewer.";
		case "too_many_mappings":
			return "At most 100 translation mappings are allowed.";
		case "conflict":
			return "Reload the glossary before saving.";
	}
}

type CreateSession = (
	input: ReturnType<typeof createSessionInput>,
) => Promise<{ slug: string }>;

function useCreateEventForm(
	createSession: CreateSession,
	onCreated: (slug: string) => void,
) {
	return useForm({
		defaultValues: DEFAULT_FORM_VALUES,
		validators: { onSubmit: validateCreateEventForm },
		onSubmit: async ({ value, formApi }) => {
			formApi.setErrorMap({ onSubmit: undefined });

			try {
				const { slug } = await createSession(createSessionInput(value));
				formApi.reset(DEFAULT_FORM_VALUES);
				onCreated(slug);
			} catch (err) {
				if (err instanceof TranslationMappingInputError) {
					formApi.setErrorMap({
						onSubmit: {
							form: err.message,
							fields: {},
						},
					});

					return;
				}

				const failure = getPublicConvexError(err, "Couldn't create event");
				formApi.setErrorMap({
					onSubmit: {
						form: failure.message,
						fields: {},
					},
				});
				throw err;
			}
		},
	});
}

type CreateEventFormApi = ReturnType<typeof useCreateEventForm>;

type FormFieldMessage = string | { message: string };

type SubmitError =
	| {
			form?: FormFieldMessage;
			fields?: Partial<Record<keyof FormValues, FormFieldMessage>>;
	  }
	| FormFieldMessage;

function validationErrorMessage(error: FormFieldMessage): string {
	return Predicate.isString(error) ? error : error.message;
}

function fieldErrorMessage(
	errors: ReadonlyArray<FormFieldMessage | undefined>,
): string | undefined {
	const error = errors[0];

	if (error === undefined) return undefined;

	return validationErrorMessage(error);
}

function getFormErrorMessage(
	error: SubmitError | undefined,
): string | undefined {
	if (error === undefined) return undefined;

	if (Predicate.isString(error)) return error;

	if ("message" in error) {
		return error.message;
	}

	if (error.form !== undefined) {
		return validationErrorMessage(error.form);
	}

	return undefined;
}

const STEPS = [
	{
		title: "Event details",
		description: "Name your talk. Description and date are optional.",
		fields: ["eventName"] as const,
	},
	{
		title: "Languages",
		description:
			"Choose the languages your audience can read. Speech is detected automatically.",
		fields: ["audienceLanguages"] as const,
	},
];

const QUICK_AUDIENCE_CODES = ["en", "zh", "ja", "ko", "es", "fr"] as const;

const STEP_EASE = "cubic-bezier(0.23, 1, 0.32, 1)";

function stepEnterClass(direction?: number): string {
	return cn(
		"animate-in fade-in duration-200 fill-mode-backwards motion-reduce:animate-none",
		direction !== undefined &&
			(direction >= 0 ? "slide-in-from-right-3" : "slide-in-from-left-3"),
	);
}

function StepPanel({
	step,
	direction,
	children,
}: {
	step: number;
	direction: number;
	children: React.ReactNode;
}) {
	return (
		<div
			key={step}
			className={cn("w-full", stepEnterClass(direction))}
			style={{ animationTimingFunction: STEP_EASE }}
		>
			{children}
		</div>
	);
}

export function CreateEventForm({
	triggerVariant = "primary",
	triggerSize,
	defaultOpen = false,
	onCreated,
}: {
	triggerVariant?: "primary" | "outline";
	triggerSize?: ButtonSize;
	defaultOpen?: boolean;
	onCreated: (slug: string) => void;
}) {
	const createSession = useMutation(api.sessions.create);

	return (
		<CreateEventFormView
			triggerVariant={triggerVariant}
			triggerSize={triggerSize}
			defaultOpen={defaultOpen}
			createSession={createSession}
			onCreated={onCreated}
		/>
	);
}

export function CreateEventFormView({
	triggerVariant = "primary",
	triggerSize,
	defaultOpen = false,
	createSession,
	onCreated,
}: {
	triggerVariant?: "primary" | "outline";
	triggerSize?: ButtonSize;
	defaultOpen?: boolean;
	createSession: CreateSession;
	onCreated: (slug: string) => void;
}) {
	const [open, setOpen] = useState(defaultOpen);
	const [currentStep, setCurrentStep] = useState(0);
	const [direction, setDirection] = useState(1);

	const form = useCreateEventForm(createSession, (slug) => {
		setOpen(false);
		setCurrentStep(0);
		setDirection(1);
		onCreated(slug);
	});

	const reset = () => {
		form.reset(DEFAULT_FORM_VALUES);
		setCurrentStep(0);
		setDirection(1);
	};

	const nextStep = async () => {
		const fields = STEPS[currentStep].fields;

		if (fields.length > 0) {
			const errors = await form.validateField(fields[0], "submit");

			if (errors.length > 0) return;
		}

		if (currentStep === STEPS.length - 1) {
			if (form.state.isSubmitting) return;
			void form.handleSubmit().catch((error) => {
				if (!(error instanceof ConvexError)) throw error;
			});

			return;
		}

		setDirection(1);
		setCurrentStep((s) => s + 1);
	};

	const prevStep = () => {
		if (currentStep === 0) return;
		setDirection(-1);
		setCurrentStep((s) => s - 1);
	};

	const isLastStep = currentStep === STEPS.length - 1;
	const progressPercent = Math.round(((currentStep + 1) / STEPS.length) * 100);

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				setOpen(next);

				if (!next) reset();
			}}
		>
			<DialogTrigger
				render={
					<Button
						tone={triggerVariant === "outline" ? "secondary" : "primary"}
						size={
							triggerSize ?? (triggerVariant === "outline" ? "sm" : "default")
						}
					/>
				}
			>
				<Icon name="plus" size={14} />
				New event
			</DialogTrigger>
			<DialogContent className="gap-4" showCloseButton={false}>
				<div className="space-y-3">
					<div className="flex items-start justify-between gap-4">
						<div
							key={currentStep}
							aria-live="polite"
							aria-atomic="true"
							className={cn("min-w-0 flex-1 space-y-1", stepEnterClass())}
							style={{ animationTimingFunction: STEP_EASE }}
						>
							<DialogTitle>{STEPS[currentStep].title}</DialogTitle>
							<DialogDescription>
								{STEPS[currentStep].description}
							</DialogDescription>
						</div>
						<DialogClose
							data-kit="button"
							data-tone="ghost"
							data-size="icon-sm"
							aria-label="Close"
						>
							<Icon name="close" size={14} />
							<span className="sr-only">Close</span>
						</DialogClose>
					</div>
					<Progress
						label={`Step ${currentStep + 1} of ${STEPS.length}`}
						value={progressPercent}
					/>
				</div>

				<Separator />

				<div className="relative">
					<form.Subscribe selector={(state) => state.isSubmitting}>
						{(isSubmitting) => (
							<fieldset
								disabled={isSubmitting}
								className="m-0 min-w-0 border-0 p-0"
							>
								<StepPanel step={currentStep} direction={direction}>
									{currentStep === 0 && <StepEventDetails form={form} />}
									{currentStep === 1 && <StepLanguages form={form} />}
								</StepPanel>
							</fieldset>
						)}
					</form.Subscribe>
				</div>

				<Separator />

				<div className="flex flex-col gap-3">
					<form.Subscribe selector={(state) => state.errorMap.onSubmit}>
						{(submitError) => {
							const message = getFormErrorMessage(submitError);

							return message ? (
								<Alert tone="danger" title="Error">
									{message}
								</Alert>
							) : null;
						}}
					</form.Subscribe>
					<form.Subscribe selector={(state) => state.isSubmitting}>
						{(isSubmitting) => (
							<div className="flex items-center justify-between gap-3">
								<Button
									tone="secondary"
									size="sm"
									type="button"
									onClick={prevStep}
									disabled={currentStep === 0 || isSubmitting}
								>
									<Icon name="prev" size={14} />
									Back
								</Button>
								<Button
									type="button"
									tone="primary"
									size="sm"
									onClick={() => void nextStep()}
									disabled={isSubmitting}
								>
									{isLastStep ? (
										<>
											{isSubmitting ? "Creating…" : "Create event"}
											<Icon name="check" size={14} />
										</>
									) : (
										<>
											Next
											<Icon name="next" size={14} />
										</>
									)}
								</Button>
							</div>
						)}
					</form.Subscribe>
				</div>
			</DialogContent>
		</Dialog>
	);
}

function StepEventDetails({ form }: { form: CreateEventFormApi }) {
	return (
		<div className="space-y-4">
			<form.Field
				name="eventName"
				validators={{ onSubmit: ({ value }) => validateEventName(value) }}
			>
				{(field) => (
					<Field>
						<FieldLabel htmlFor={field.name}>Event Name</FieldLabel>
						<Input
							id={field.name}
							name={field.name}
							placeholder="e.g. Author Talk: The Night Library"
							value={field.state.value}
							onBlur={field.handleBlur}
							onChange={(event) => field.handleChange(event.target.value)}
						/>
						<FieldError>
							{fieldErrorMessage(field.state.meta.errors)}
						</FieldError>
					</Field>
				)}
			</form.Field>

			<form.Field name="eventDescription">
				{(field) => (
					<Field>
						<FieldLabel htmlFor={field.name}>Event Description</FieldLabel>
						<Textarea
							id={field.name}
							name={field.name}
							placeholder="Brief description of the event"
							className="min-h-24"
							value={field.state.value}
							onBlur={field.handleBlur}
							onChange={(event) => field.handleChange(event.target.value)}
						/>
					</Field>
				)}
			</form.Field>

			<form.Field name="eventDate">
				{(field) => {
					const eventDate = field.state.value;

					return (
						<EventDateField
							name={field.name}
							value={eventDate}
							onChange={(date) => field.handleChange(date)}
						/>
					);
				}}
			</form.Field>
		</div>
	);
}

const LONG_MONTH_NAMES = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
] as const;

function formatEventDateLabel(date: Date): string {
	return `${LONG_MONTH_NAMES[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

function EventDateField({
	name,
	value,
	onChange,
}: {
	name: string;
	value: Date | undefined;
	onChange: (date: Date | undefined) => void;
}) {
	const [open, setOpen] = useState(false);

	return (
		<Field>
			<Label htmlFor={name}>Event Date</Label>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger
					render={
						<Button
							id={name}
							tone="secondary"
							size="sm"
							className="w-full justify-start"
						/>
					}
				>
					<Icon name="calendar" size={14} />
					{value ? (
						formatEventDateLabel(value)
					) : (
						<span className="opacity-60">Pick a date</span>
					)}
				</PopoverTrigger>
				<PopoverContent className="w-auto p-3" align="start">
					<Calendar
						selected={value}
						onSelect={(next) => {
							onChange(next);
							setOpen(false);
						}}
					/>
				</PopoverContent>
			</Popover>
		</Field>
	);
}

function StepLanguages({ form }: { form: CreateEventFormApi }) {
	return (
		<form.Field
			name="audienceLanguages"
			validators={{
				onSubmit: ({ value }) => validateAudienceLanguages(value),
			}}
		>
			{(audienceField) => {
				const selected = [...audienceField.state.value];

				const quickLanguages = QUICK_AUDIENCE_CODES.filter(
					(code) => !selected.includes(code),
				);

				const addLanguage = (code: string) => {
					if (selected.includes(code)) return;
					audienceField.handleChange([...selected, code]);
				};

				return (
					<div className="space-y-5">
						<Field>
							<LabelWithHint
								label="Caption languages"
								hint="Languages your audience can read. Spoken speech is transcribed automatically in any language."
							/>
							<LanguageChips
								selected={selected}
								onRemove={(code) =>
									audienceField.handleChange(selected.filter((c) => c !== code))
								}
								addButton={
									<AddLanguageButton
										disabledCodes={selected}
										onAdd={addLanguage}
									/>
								}
							/>
							<FieldError>
								{fieldErrorMessage(audienceField.state.meta.errors)}
							</FieldError>
						</Field>

						{quickLanguages.length > 0 ? (
							<div data-session-strip className="space-y-2.5 p-3.5">
								<p data-kit="label" className="text-muted-foreground">
									Quick add
								</p>
								<div className="flex flex-wrap gap-2">
									{quickLanguages.map((code) => (
										<Button
											key={code}
											type="button"
											size="sm"
											tone="secondary"
											onClick={() => addLanguage(code)}
										>
											<Icon name="plus" size={12} />
											{getCommonLanguageName(code)}
										</Button>
									))}
								</div>
							</div>
						) : null}

						<form.Field name="translationMappings">
							{(mappingField) => {
								const projection = projectTranslationMappingDraft(
									createTranslationMappingDraft({
										rows: [...mappingField.state.value],
									}),
									selected,
								);

								const issues = projection.ok ? [] : projection.issues;

								return (
									<TranslationMappingsField
										mappings={mappingField.state.value}
										audienceCodes={selected}
										issues={issues}
										onChange={(mappings) => mappingField.handleChange(mappings)}
									/>
								);
							}}
						</form.Field>
					</div>
				);
			}}
		</form.Field>
	);
}

function LanguageChips({
	selected,
	onRemove,
	addButton,
}: {
	selected: string[];
	onRemove: (code: string) => void;
	addButton: React.ReactNode;
}) {
	return (
		<div className="flex flex-wrap items-center gap-2">
			{addButton}
			{selected.map((code) => (
				<Badge key={code} tone="info" className="gap-1.5 py-1 pr-1.5 pl-2.5">
					{getCommonLanguageName(code)}
					<button
						type="button"
						className="inline-flex size-4 items-center justify-center rounded-xs opacity-70 hover:text-destructive hover:opacity-100"
						aria-label={`Remove ${getCommonLanguageName(code)}`}
						onClick={() => onRemove(code)}
					>
						<Icon name="close" size={12} />
					</button>
				</Badge>
			))}
		</div>
	);
}

function AddLanguageButton({
	disabledCodes,
	onAdd,
	disabled = false,
}: {
	disabledCodes: string[];
	onAdd: (code: string) => void;
	disabled?: boolean;
}) {
	const [open, setOpen] = useState(false);

	const available = COMMON_LANGUAGES.filter(
		(lang) => !disabledCodes.includes(lang.code),
	);

	return (
		<Popover open={open} onOpenChange={setOpen} modal>
			<PopoverTrigger
				disabled={disabled || available.length === 0}
				render={<Button tone="secondary" size="sm" />}
			>
				<Icon name="plus" size={12} />
				Add language
			</PopoverTrigger>
			<PopoverContent className="w-60 p-2" align="start">
				<Command
					onAction={(code) => {
						onAdd(code);
						setOpen(false);
					}}
				>
					<CommandInput
						aria-label="Search language"
						placeholder="Search language..."
					/>
					<CommandEmpty>No language found.</CommandEmpty>
					<CommandList>
						<CommandGroup>
							{available.map((lang) => (
								<CommandItem
									key={lang.code}
									value={lang.code}
									label={lang.name}
								>
									<CommandItemText />
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
