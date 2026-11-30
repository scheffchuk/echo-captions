import { FieldLabel } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Tooltip } from "@/components/ui/tooltip";

export function LabelWithHint({
	htmlFor,
	label,
	hint,
}: {
	htmlFor?: string;
	label: string;
	hint: string;
}) {
	return (
		<FieldLabel htmlFor={htmlFor} className="inline-flex items-center gap-2">
			{label}
			<Tooltip label={hint}>
				<Icon name="info" size={14} />
			</Tooltip>
		</FieldLabel>
	);
}
