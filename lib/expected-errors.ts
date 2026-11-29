import { ConvexError } from "convex/values";
import { Predicate } from "effect";

export type PublicConvexError = {
	code: string | undefined;
	message: string;
};

export function getPublicConvexError(
	cause: unknown,
	fallbackMessage: string,
): PublicConvexError {
	if (!(cause instanceof ConvexError)) throw cause;
	const data: unknown = cause.data;

	if (Predicate.isString(data) && data.length > 0) {
		return { code: undefined, message: data };
	}

	if (
		Predicate.isObject(data) &&
		Predicate.hasProperty(data, "code") &&
		Predicate.hasProperty(data, "message") &&
		Predicate.isString(data.code) &&
		Predicate.isString(data.message) &&
		data.message.length > 0
	) {
		return { code: data.code, message: data.message };
	}

	return { code: undefined, message: fallbackMessage };
}

export function getClipboardErrorMessage(
	cause: unknown,
	fallbackMessage: string,
): string {
	const name =
		Predicate.isObject(cause) &&
		Predicate.hasProperty(cause, "name") &&
		Predicate.isString(cause.name)
			? cause.name
			: undefined;

	if (
		name === "NotAllowedError" ||
		name === "SecurityError" ||
		name === "NotFoundError"
	) {
		return fallbackMessage;
	}

	throw cause;
}
