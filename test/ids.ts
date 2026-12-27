import type { Id, TableNames } from "../convex/_generated/dataModel";

export function testId<TableName extends TableNames>(
	_table: TableName,
	value: string,
): Id<TableName> {
	return value as Id<TableName>;
}
