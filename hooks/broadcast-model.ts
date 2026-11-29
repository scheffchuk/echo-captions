import { ConvexError } from "convex/values";
import { Data, Predicate } from "effect";
import type { Id } from "@/convex/_generated/dataModel";

export class BroadcastCommandConflict extends Data.TaggedError(
	"BroadcastCommandConflict",
)<{ readonly message: string }> {}

export class DisconnectTimeout extends Data.TaggedError("DisconnectTimeout")<{
	readonly message: string;
}> {}

export class BroadcastCommandError extends Data.TaggedError(
	"BroadcastCommandError",
)<{ readonly message: string }> {}

export class RealtimeTranscriptionError extends Data.TaggedError(
	"RealtimeTranscriptionError",
)<{ readonly message: string }> {}

export type BroadcastCommand =
	| { kind: "start" }
	| { kind: "stop"; broadcastId: Id<"broadcasts"> }
	| { kind: "abandon"; broadcastId: Id<"broadcasts"> };

export type BroadcastCommandResult = {
	kind: BroadcastCommand["kind"];
	broadcastId: Id<"broadcasts">;
};

export function createBroadcastCommandGate() {
	let busy = false;

	return {
		isBusy: () => busy,
		run: async <A>(execute: () => Promise<A>): Promise<A> => {
			if (busy) {
				throw new BroadcastCommandConflict({
					message: "Another Broadcast command is already running",
				});
			}

			busy = true;

			try {
				return await execute();
			} finally {
				busy = false;
			}
		},
	};
}

export function toBroadcastCommandError(
	cause: unknown,
):
	| BroadcastCommandConflict
	| DisconnectTimeout
	| BroadcastCommandError
	| RealtimeTranscriptionError {
	if (
		cause instanceof BroadcastCommandConflict ||
		cause instanceof DisconnectTimeout ||
		cause instanceof BroadcastCommandError ||
		cause instanceof RealtimeTranscriptionError
	) {
		return cause;
	}

	if (cause instanceof ConvexError) {
		const data: unknown = cause.data;

		const message =
			Predicate.isObject(data) &&
			Predicate.hasProperty(data, "message") &&
			Predicate.isString(data.message) &&
			data.message.length > 0
				? data.message
				: "Broadcast command failed";

		return new BroadcastCommandError({ message });
	}

	throw cause;
}

export function ignorePresentedBroadcastError(cause: unknown): void {
	toBroadcastCommandError(cause);
}
