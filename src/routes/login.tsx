import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Predicate } from "effect";
import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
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

	const handleNavigate = useCallback(
		(options: { href: string }) => {
			void navigate(options);
		},
		[navigate],
	);

	return (
		<LoginView redirect={redirect} navigate={handleNavigate} auth={auth} />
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

function getLoginFormCopy(creating: boolean, isSubmitting: boolean) {
	if (creating) {
		return {
			subtitle: "Create an account to run captions.",
			cardTitle: "Operator setup",
			passwordAutoComplete: "new-password",
			submitLabel: isSubmitting ? "Creating account…" : "Create account",
			toggleLabel: "Already have an account? Sign in",
		};
	}

	return {
		subtitle: "Sign in to run captions.",
		cardTitle: "Operator access",
		passwordAutoComplete: "current-password",
		submitLabel: isSubmitting ? "Signing in…" : "Sign in",
		toggleLabel: "Need an account? Create one",
	};
}

function LoginCredentialsFields({
	email,
	password,
	passwordAutoComplete,
	isSubmitting,
	showValidation,
	onEmailChange,
	onPasswordChange,
	onInvalid,
}: {
	email: string;
	password: string;
	passwordAutoComplete: string;
	isSubmitting: boolean;
	showValidation: boolean;
	onEmailChange: (value: string) => void;
	onPasswordChange: (value: string) => void;
	onInvalid: () => void;
}) {
	const emailInvalid = showValidation && email.length === 0;
	const passwordInvalid = showValidation && password.length < 8;

	return (
		<>
			<Field name="email" invalid={emailInvalid || undefined}>
				<FieldLabel htmlFor="email">Email</FieldLabel>
				<Input
					id="email"
					name="email"
					type="email"
					autoComplete="username"
					value={email}
					onValueChange={onEmailChange}
					onInvalid={onInvalid}
					placeholder="Email"
					required
					disabled={isSubmitting}
					className="w-full"
				/>
				{emailInvalid ? <FieldError>Email is required</FieldError> : null}
			</Field>
			<Field name="password" invalid={passwordInvalid || undefined}>
				<FieldLabel htmlFor="password">Password</FieldLabel>
				<PasswordInput
					name="password"
					autoComplete={passwordAutoComplete}
					value={password}
					onValueChange={onPasswordChange}
					required
					disabled={isSubmitting}
					className="w-full"
				>
					<PasswordInputControl
						id="password"
						placeholder="Password"
						minLength={8}
						onInvalid={onInvalid}
					/>
					<PasswordInputToggle aria-label="Show password" />
				</PasswordInput>
				{passwordInvalid ? (
					<FieldError>Password must be at least 8 characters</FieldError>
				) : null}
			</Field>
		</>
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

	const copy = getLoginFormCopy(flow === "signUp", isSubmitting);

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
				<EchoWordmark subtitle={copy.subtitle} />

				<Card title={copy.cardTitle}>
					<form
						onSubmit={(event) => void handleSubmit(event)}
						className="space-y-4"
					>
						<LoginCredentialsFields
							email={email}
							password={password}
							passwordAutoComplete={copy.passwordAutoComplete}
							isSubmitting={isSubmitting}
							showValidation={showValidation}
							onEmailChange={setEmail}
							onPasswordChange={setPassword}
							onInvalid={() => setShowValidation(true)}
						/>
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
								{copy.submitLabel}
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
									{copy.toggleLabel}
								</Button>
							) : null}
						</div>
					</form>
				</Card>
			</div>
		</OperatorChrome>
	);
}
