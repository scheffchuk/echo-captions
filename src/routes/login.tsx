import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Predicate } from "effect";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { EchoWordmark } from "@/components/echo-wordmark";
import { PageLoading } from "@/components/loading-states";
import { OperatorChrome } from "@/components/operator-chrome";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	PasswordInput,
	PasswordInputControl,
	PasswordInputToggle,
} from "@/components/ui/password-input";
import {
	getOperatorAuthErrorMessage,
	type LoginFlow,
	useOperatorAuth,
} from "../lib/auth/operator";
import { getBrowserOrigin, normalizeReturnTo } from "../lib/auth/return-to";

export const Route = createFileRoute("/login")({
	validateSearch: (search): { redirect?: string } =>
		Predicate.isString(search.redirect) ? { redirect: search.redirect } : {},
	component: LoginPage,
});

export function LoginPage() {
	const navigate = useNavigate();
	const { redirect } = Route.useSearch();
	const auth = useOperatorAuth();

	return (
		<LoginView
			redirect={redirect}
			navigate={(options) => {
				void navigate(options);
			}}
			auth={auth}
		/>
	);
}

export function LoginView({
	redirect,
	navigate,
	auth,
}: {
	redirect: string | undefined;
	navigate: (options: { href: string }) => void;
	auth: ReturnType<typeof useOperatorAuth>;
}) {
	const {
		status,
		isOperator,
		defaultFlow,
		canSignUp,
		signInWithPassword,
		signOut,
	} = auth;

	const destination = normalizeReturnTo(redirect, getBrowserOrigin());
	const hasNavigated = useRef(false);

	useEffect(() => {
		if (
			status === "authenticated" &&
			isOperator === true &&
			!hasNavigated.current
		) {
			hasNavigated.current = true;
			void navigate({ href: destination });
		}
	}, [destination, isOperator, navigate, status]);

	if (status === "authenticated" && isOperator === false) {
		return <OperatorAccessDenied onSignOut={signOut} />;
	}

	if (status !== "unauthenticated" || defaultFlow === "loading") {
		return <PageLoading />;
	}

	return (
		<LoginForm
			canSignUp={canSignUp}
			defaultFlow={defaultFlow}
			signInWithPassword={signInWithPassword}
		/>
	);
}

function OperatorAccessDenied({
	onSignOut,
}: {
	onSignOut: () => Promise<void>;
}) {
	return (
		<OperatorChrome className="flex items-center justify-center p-6">
			<Card title="Access denied" className="w-full max-w-md">
				<div className="space-y-5">
					<EchoWordmark subtitle="This account can’t operate Echo." />
					<Button
						type="button"
						tone="primary"
						className="w-full"
						onClick={() => void onSignOut()}
					>
						Sign out
					</Button>
				</div>
			</Card>
		</OperatorChrome>
	);
}

export function LoginForm({
	canSignUp,
	defaultFlow,
	signInWithPassword,
}: {
	canSignUp: boolean;
	defaultFlow: LoginFlow;
	signInWithPassword: (args: {
		email: string;
		password: string;
		flow: LoginFlow;
	}) => Promise<void>;
}) {
	const [flow, setFlow] = useState<LoginFlow>(
		canSignUp ? defaultFlow : "signIn",
	);

	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [showValidation, setShowValidation] = useState(false);

	const creating = flow === "signUp";

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();

		if (isSubmitting) return;

		if (email.length === 0 || password.length < 8) {
			setShowValidation(true);

			return;
		}

		setSubmitError(null);
		setIsSubmitting(true);

		try {
			await signInWithPassword({ email, password, flow });
		} catch (error) {
			setSubmitError(getOperatorAuthErrorMessage(error));
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<OperatorChrome className="flex items-center justify-center p-6">
			<div className="w-full max-w-md space-y-6">
				<EchoWordmark
					subtitle={
						creating
							? "Create an account to run captions."
							: "Sign in to run captions."
					}
				/>

				<Card title={creating ? "Operator setup" : "Operator access"}>
					<form
						onSubmit={(event) => void handleSubmit(event)}
						className="space-y-4"
					>
						<Field
							name="email"
							invalid={(showValidation && email.length === 0) || undefined}
						>
							<FieldLabel htmlFor="email">Email</FieldLabel>
							<Input
								id="email"
								name="email"
								type="email"
								autoComplete="username"
								value={email}
								onValueChange={(value) => setEmail(value)}
								onInvalid={() => setShowValidation(true)}
								placeholder="Email"
								required
								disabled={isSubmitting}
								className="w-full"
							/>
							{showValidation && email.length === 0 ? (
								<FieldError>Email is required</FieldError>
							) : null}
						</Field>
						<Field
							name="password"
							invalid={(showValidation && password.length < 8) || undefined}
						>
							<FieldLabel htmlFor="password">Password</FieldLabel>
							<PasswordInput
								name="password"
								autoComplete={creating ? "new-password" : "current-password"}
								value={password}
								onValueChange={(value) => setPassword(value)}
								required
								disabled={isSubmitting}
								className="w-full"
							>
								<PasswordInputControl
									id="password"
									placeholder="Password"
									minLength={8}
									onInvalid={() => setShowValidation(true)}
								/>
								<PasswordInputToggle aria-label="Show password" />
							</PasswordInput>
							{showValidation && password.length < 8 ? (
								<FieldError>Password must be at least 8 characters</FieldError>
							) : null}
						</Field>
						{submitError ? (
							<Alert tone="danger" title="Authentication error">
								{submitError}
							</Alert>
						) : null}
						<div className="space-y-2.5 pt-2">
							<Button
								type="submit"
								tone="primary"
								className="w-full"
								disabled={isSubmitting}
							>
								{isSubmitting
									? creating
										? "Creating account…"
										: "Signing in…"
									: creating
										? "Create account"
										: "Sign in"}
							</Button>
							{canSignUp ? (
								<Button
									type="button"
									tone="ghost"
									size="sm"
									className="w-full"
									disabled={isSubmitting}
									onClick={() =>
										setFlow((current) =>
											current === "signUp" ? "signIn" : "signUp",
										)
									}
								>
									{creating
										? "Already have an account? Sign in"
										: "Need an account? Create one"}
								</Button>
							) : null}
						</div>
					</form>
				</Card>
			</div>
		</OperatorChrome>
	);
}
