import { LabelWithHint } from "@/components/label-with-hint";
import { Button } from "@/components/ui/button";
import { Field, FieldError } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { getCommonLanguageName } from "@/lib/languages";
import type { TranslationMapping } from "@/shared/translationMappings";
import type {
	TranslationMappingDraftIssue,
	TranslationMappingDraftRow,
	TranslationMappingIdFactory,
} from "@/src/lib/translationMappingDraft";

const browserIdFactory: TranslationMappingIdFactory = () => crypto.randomUUID();

const issueMessages: Record<TranslationMappingDraftIssue["code"], string> = {
	too_many_mappings: "Remove some mappings before saving.",
	incomplete_row: "Complete this mapping or remove the row.",
	invalid_audience_language: "Choose an Audience language.",
	term_too_long: "Terms must be 200 Unicode characters or fewer.",
	translation_too_long: "Replacements must be 200 Unicode characters or fewer.",
	duplicate_mapping: "This term already has a mapping for this language.",
	conflict: "Reload the glossary before saving.",
};

export function TranslationMappingsField({
	mappings,
	audienceCodes,
	issues = [],
	onChange,
	disabled = false,
	idFactory = browserIdFactory,
}: {
	mappings: ReadonlyArray<TranslationMappingDraftRow>;
	audienceCodes: string[];
	issues?: TranslationMappingDraftIssue[];
	onChange: (mappings: TranslationMappingDraftRow[]) => void;
	disabled?: boolean;
	idFactory?: TranslationMappingIdFactory;
}) {
	const updateMapping = (id: string, patch: Partial<TranslationMapping>) => {
		onChange(
			mappings.map((row) => (row.id === id ? { ...row, ...patch } : row)),
		);
	};

	const globalIssues = issues.filter((item) => item.rowId === "$draft");

	const audienceItems = audienceCodes.map((code) => ({
		value: code,
		label: getCommonLanguageName(code),
	}));

	return (
		<Field>
			<LabelWithHint
				label="Translation Mappings"
				hint="How a term should translate into each language."
			/>
			{mappings.length === 0 ? (
				<p className="font-sans text-xs text-muted-foreground">
					Optional. Add domain terms, or create the event without a glossary.
				</p>
			) : null}
			{globalIssues.length > 0 ? (
				<FieldError>
					{globalIssues.map((item) => issueMessages[item.code]).join(" ")}
				</FieldError>
			) : null}
			<div className="space-y-3">
				{mappings.map((mapping) => (
					<div key={mapping.id} className="space-y-1">
						<div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_136px_minmax(0,1fr)_auto] sm:items-center">
							<Input
								placeholder="e.g. shici"
								value={mapping.term}
								disabled={disabled}
								aria-invalid={issues.some(
									(item) => item.rowId === mapping.id && item.field === "term",
								)}
								onValueChange={(value) =>
									updateMapping(mapping.id, { term: value })
								}
							/>
							<Select
								items={audienceItems}
								value={mapping.targetLanguage || null}
								disabled={disabled}
								placeholder="Language"
								onValueChange={(value) =>
									updateMapping(mapping.id, {
										targetLanguage: value ?? "",
									})
								}
							>
								<SelectTrigger aria-label="Target language" className="w-full">
									<SelectValue placeholder="Language" />
								</SelectTrigger>
								<SelectContent>
									{audienceItems.map((item) => (
										<SelectItem key={item.value} value={item.value}>
											{item.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<Input
								placeholder="e.g. poetry"
								value={mapping.translation}
								disabled={disabled}
								aria-invalid={issues.some(
									(item) =>
										item.rowId === mapping.id && item.field === "translation",
								)}
								onValueChange={(value) =>
									updateMapping(mapping.id, { translation: value })
								}
							/>
							<Button
								type="button"
								tone="ghost"
								size="icon-sm"
								className="justify-self-end sm:justify-self-auto"
								disabled={disabled}
								aria-label="Remove mapping"
								onClick={() =>
									onChange(mappings.filter((row) => row.id !== mapping.id))
								}
							>
								<Icon name="close" size={14} />
							</Button>
						</div>
						<FieldError>
							{issues
								.filter((item) => item.rowId === mapping.id)
								.map((item) => issueMessages[item.code])
								.join(" ")}
						</FieldError>
					</div>
				))}
				<Button
					type="button"
					tone="secondary"
					size="sm"
					disabled={disabled || audienceCodes.length === 0}
					title={
						audienceCodes.length === 0
							? "Add spoken or audience languages first"
							: undefined
					}
					onClick={() =>
						onChange([
							...mappings,
							{
								id: idFactory(),
								term: "",
								targetLanguage: "",
								translation: "",
							},
						])
					}
				>
					<Icon name="plus" size={12} />
					Add mapping
				</Button>
			</div>
		</Field>
	);
}
