import { useState } from "react";
import { Button, type ButtonSize } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import {
	formatLanguageLabelCompact,
	formatLanguagePairLabel,
	formatLanguagePairLabelCompact,
	getCommonLanguageName,
	type LanguagePair,
} from "@/lib/languages";
import { cn } from "@/lib/utils";

const MAX_DISPLAY_LANGUAGES = 2;

function pairLabel(
	pair: LanguagePair,
	compact: boolean,
	compactSeparator?: string,
	lowercaseCompact?: boolean,
): string {
	if (pair.length === 2) {
		if (compact) {
			if (compactSeparator !== undefined) {
				const joined = `${pair[0]}${compactSeparator}${pair[1]}`;

				return lowercaseCompact ? joined.toLowerCase() : joined.toUpperCase();
			}

			const formatted = formatLanguagePairLabelCompact(pair);

			return lowercaseCompact ? formatted.toLowerCase() : formatted;
		}

		return formatLanguagePairLabel(pair);
	}

	if (compact) {
		const formatted = formatLanguageLabelCompact(pair[0]);

		return lowercaseCompact ? formatted.toLowerCase() : formatted;
	}

	return getCommonLanguageName(pair[0]);
}

export function LanguagePairPicker({
	languages,
	pair,
	onChange,
	size = "default",
	compact = false,
	compactSeparator,
	lowercaseCompact = false,
	mode = "pair",
	className,
}: {
	languages: string[];
	pair: LanguagePair;
	onChange: (pair: LanguagePair) => void;
	size?: ButtonSize;
	compact?: boolean;
	compactSeparator?: string;
	lowercaseCompact?: boolean;
	/** `audience`: single-select primary + optional second language. `pair`: multi toggle. */
	mode?: "pair" | "audience";
	className?: string;
}) {
	const [open, setOpen] = useState(false);
	const [pickingTranslation, setPickingTranslation] = useState(false);
	const selected = pair.length === 2 ? pair : [pair[0]];
	const canPickTwo = languages.length >= MAX_DISPLAY_LANGUAGES;
	const isDual = pair.length === 2;
	const translationChoices = languages.filter((code) => code !== pair[0]);

	const toggleLanguage = (code: string) => {
		if (!canPickTwo) {
			onChange([code]);
			setOpen(false);

			return;
		}

		if (selected.includes(code)) {
			const next = selected.filter((item) => item !== code);

			if (next.length === 0) return;
			onChange(next.length === 2 ? [next[0], next[1]] : [next[0]]);

			return;
		}

		if (selected.length === 1) {
			onChange([selected[0], code]);
			setOpen(false);

			return;
		}

		onChange([selected[0], code]);
		setOpen(false);
	};

	const selectAudienceLanguage = (code: string) => {
		onChange([code]);
		setPickingTranslation(false);
		setOpen(false);
	};

	const selectTranslation = (code: string) => {
		if (code === pair[0]) return;
		onChange([pair[0], code]);
		setPickingTranslation(false);
		setOpen(false);
	};

	const hideTranslation = () => {
		onChange([pair[0]]);
		setPickingTranslation(false);
	};

	if (languages.length === 0) return null;

	return (
		<Popover
			open={open}
			presentation={mode === "audience" ? "auto" : undefined}
			onOpenChange={(next) => {
				setOpen(next);

				if (!next) setPickingTranslation(false);
			}}
		>
			<PopoverTrigger
				render={
					<Button
						tone="secondary"
						size={size}
						className={cn(
							"justify-between",
							compact ? "w-auto" : "min-w-[140px]",
							className,
						)}
						aria-label={mode === "audience" ? "Language" : "Display languages"}
					/>
				}
			>
				<span className="truncate">
					{pairLabel(pair, compact, compactSeparator, lowercaseCompact)}
				</span>
				<Icon name="chevron-down" size={14} />
			</PopoverTrigger>
			<PopoverContent align="end" className="w-max min-w-48 p-2">
				<PopoverTitle className="sr-only">
					{mode === "audience" ? "Choose language" : "Display languages"}
				</PopoverTitle>
				{mode === "audience" ? (
					<div className="flex flex-col gap-1">
						{pickingTranslation ? (
							<>
								<p data-kit="label" className="px-2 py-1 text-muted-foreground">
									Also show
								</p>
								{translationChoices.map((code) => (
									<button
										key={code}
										type="button"
										onClick={() => selectTranslation(code)}
										className="flex min-h-10 items-center gap-2 whitespace-nowrap rounded-sm px-2.5 py-1.5 font-mono text-xs uppercase tracking-wider text-foreground hover:bg-primary hover:text-primary-foreground"
									>
										{getCommonLanguageName(code)}
									</button>
								))}
								<button
									type="button"
									onClick={() => setPickingTranslation(false)}
									className="mt-1 min-h-10 px-2.5 py-1.5 text-left font-mono text-xs uppercase tracking-wider text-muted-foreground hover:text-foreground"
								>
									Back
								</button>
							</>
						) : (
							<>
								<p data-kit="label" className="px-2 py-1 text-muted-foreground">
									Your language
								</p>
								{languages.map((code) => {
									const isPrimary = pair[0] === code;

									return (
										<button
											key={code}
											type="button"
											onClick={() => selectAudienceLanguage(code)}
											className={cn(
												"flex min-h-10 items-center gap-2 whitespace-nowrap rounded-sm px-2.5 py-1.5 font-mono text-xs uppercase tracking-wider hover:bg-primary hover:text-primary-foreground",
												isPrimary && "bg-foreground text-background",
											)}
										>
											<span className="flex size-4 items-center justify-center">
												{isPrimary ? <Icon name="check" size={12} /> : null}
											</span>
											{getCommonLanguageName(code)}
										</button>
									);
								})}
								{canPickTwo ? (
									<div className="mt-1 space-y-1 pt-1">
										<Separator />
										{isDual ? (
											<button
												type="button"
												onClick={hideTranslation}
												className="flex min-h-10 w-full items-center rounded-sm px-2.5 py-1.5 text-left font-mono text-xs uppercase tracking-wider text-muted-foreground hover:bg-accent hover:text-foreground"
											>
												Hide {getCommonLanguageName(pair[1])}
											</button>
										) : (
											<button
												type="button"
												onClick={() => setPickingTranslation(true)}
												className="flex min-h-10 w-full items-center rounded-sm px-2.5 py-1.5 text-left font-mono text-xs uppercase tracking-wider text-foreground hover:bg-accent"
											>
												Show translation too
											</button>
										)}
									</div>
								) : null}
							</>
						)}
					</div>
				) : (
					<>
						{canPickTwo && (
							<p
								data-kit="label"
								className="mb-1 whitespace-nowrap px-2 py-1 text-muted-foreground"
							>
								Choose up to 2 languages
							</p>
						)}
						<div className="flex flex-col gap-1">
							{languages.map((code) => {
								const isSelected = selected.includes(code);

								return (
									<button
										key={code}
										type="button"
										onClick={() => toggleLanguage(code)}
										className={cn(
											"flex items-center gap-2 whitespace-nowrap rounded-sm px-2.5 py-1.5 font-mono text-xs uppercase tracking-wider hover:bg-primary hover:text-primary-foreground",
											isSelected && "bg-foreground text-background",
										)}
									>
										<span className="flex size-4 items-center justify-center">
											{isSelected ? <Icon name="check" size={12} /> : null}
										</span>
										{getCommonLanguageName(code)}
									</button>
								);
							})}
						</div>
					</>
				)}
			</PopoverContent>
		</Popover>
	);
}
