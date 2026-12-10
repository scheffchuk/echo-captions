import {
	Drawer,
	DrawerBackdrop,
	DrawerContent,
	DrawerHandle,
	DrawerTitle,
} from "@ui-sdk/react/drawer";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Switch as SdkSwitch, SwitchThumb } from "@ui-sdk/react/switch";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { haptic } from "@/lib/haptics";
import { getCommonLanguageName, getNativeLanguageName } from "@/lib/languages";
import { cn } from "@/lib/utils";
import {
	nearestViewerTextSizeStep,
	VIEWER_TEXT_SIZE_STEPS,
	type ViewerTextSizeStep,
} from "@/lib/viewer-preferences";

const TEXT_SIZE_OPTIONS: ReadonlyArray<{
	value: ViewerTextSizeStep;
	label: string;
	previewPx: number;
}> = [
	{ value: VIEWER_TEXT_SIZE_STEPS[0], label: "Small text", previewPx: 12 },
	{ value: VIEWER_TEXT_SIZE_STEPS[1], label: "Medium text", previewPx: 15 },
	{ value: VIEWER_TEXT_SIZE_STEPS[2], label: "Large text", previewPx: 19 },
	{
		value: VIEWER_TEXT_SIZE_STEPS[3],
		label: "Extra large text",
		previewPx: 23,
	},
];

export function ViewerLanguageRowButton({
	code,
	selected,
	onSelect,
}: {
	code: string;
	selected: boolean;
	onSelect: () => void;
}) {
	const nativeName = getNativeLanguageName(code);
	const commonName = getCommonLanguageName(code);
	const showCommonName = nativeName !== commonName;

	return (
		<Button
			type="button"
			data-viewer-lang-btn
			tone={selected ? "primary" : "secondary"}
			size="lg"
			className="w-full justify-between normal-case"
			aria-pressed={selected}
			onClick={onSelect}
		>
			<span className="flex min-w-0 items-baseline gap-2 truncate font-sans text-sm font-medium">
				<span className="truncate">{nativeName}</span>
				{showCommonName ? (
					<span
						className={cn(
							"truncate text-xs font-normal",
							selected ? "text-primary-foreground/80" : "text-muted-foreground",
						)}
					>
						{commonName}
					</span>
				) : null}
			</span>
			{selected ? <Icon name="check" size={16} /> : null}
		</Button>
	);
}

export function ViewerSettingsSheet({
	open,
	onOpenChange,
	audienceLanguages,
	primaryLanguage,
	secondaryLanguage,
	showSideBySide,
	onSelectPrimaryLanguage,
	onSelectSecondaryLanguage,
	textScale,
	onTextScaleChange,
	highContrast,
	onHighContrastChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	audienceLanguages: readonly string[];
	primaryLanguage: string;
	secondaryLanguage?: string;
	showSideBySide: boolean;
	onSelectPrimaryLanguage: (code: string) => void;
	onSelectSecondaryLanguage: (code: string) => void;
	textScale: number;
	onTextScaleChange: (scale: ViewerTextSizeStep) => void;
	highContrast: boolean;
	onHighContrastChange: (enabled: boolean) => void;
}) {
	const activeStep = nearestViewerTextSizeStep(textScale);
	const highContrastId = useId();

	return (
		<Drawer
			open={open}
			onOpenChange={onOpenChange}
			side="bottom"
			driver="pointer"
		>
			<DrawerBackdrop data-kit="backdrop" />
			<DrawerContent data-kit="drawer" data-viewer-sheet>
				<div
					data-kit="drawer-body"
					className="flex max-h-[82dvh] flex-col gap-6 overflow-y-auto pt-7 pb-[max(1.25rem,env(safe-area-inset-bottom))] normal-case"
				>
					<DrawerHandle
						data-kit="drawer-grip"
						aria-label="Drag down to close settings"
					/>
					<DrawerTitle className="sr-only">Caption settings</DrawerTitle>

					{audienceLanguages.length > 0 ? (
						<section aria-label="Language" className="space-y-2.5">
							<p data-kit="label" className="text-muted-foreground">
								{showSideBySide ? "Left column language" : "Language"}
							</p>
							<div className="flex flex-col gap-2">
								{audienceLanguages.map((code) => (
									<ViewerLanguageRowButton
										key={code}
										code={code}
										selected={code === primaryLanguage}
										onSelect={() => onSelectPrimaryLanguage(code)}
									/>
								))}
							</div>
						</section>
					) : null}

					{showSideBySide && audienceLanguages.length >= 2 ? (
						<section
							aria-label="Second column language"
							className="space-y-2.5"
						>
							<p data-kit="label" className="text-muted-foreground">
								Right column language
							</p>
							<div className="flex flex-col gap-2">
								{audienceLanguages.map((code) => (
									<ViewerLanguageRowButton
										key={code}
										code={code}
										selected={code === secondaryLanguage}
										onSelect={() => onSelectSecondaryLanguage(code)}
									/>
								))}
							</div>
						</section>
					) : null}

					<section aria-label="Text size" className="space-y-2.5">
						<p data-kit="label" className="text-muted-foreground">
							Text size
						</p>
						<SegmentedControl
							data-viewer-text-size
							aria-label="Text size"
							value={String(activeStep)}
							onValueChange={(next) => {
								if (!next) return;
								const parsed = Number(next);

								const match = VIEWER_TEXT_SIZE_STEPS.find(
									(step) => step === parsed,
								);

								if (!match || match === activeStep) return;
								haptic("selection");
								onTextScaleChange(match);
							}}
						>
							{TEXT_SIZE_OPTIONS.map((option) => (
								<SegmentedControlItem
									key={option.value}
									value={String(option.value)}
									data-viewer-text-size-item
									aria-label={option.label}
								>
									<span
										aria-hidden
										className="font-sans font-medium leading-none"
										style={{ fontSize: `${option.previewPx}px` }}
									>
										Aa
									</span>
								</SegmentedControlItem>
							))}
						</SegmentedControl>
					</section>

					<section aria-label="Contrast">
						<label
							htmlFor={highContrastId}
							data-kit="switch-row"
							className="cursor-pointer"
						>
							<span data-kit="label">High contrast</span>
							<SdkSwitch
								id={highContrastId}
								data-kit="switch"
								checked={highContrast}
								onCheckedChange={(next) => {
									if (next !== highContrast) haptic("medium");
									onHighContrastChange(next);
								}}
							>
								<SwitchThumb data-kit="switch-thumb" />
							</SdkSwitch>
						</label>
					</section>
				</div>
			</DrawerContent>
		</Drawer>
	);
}
