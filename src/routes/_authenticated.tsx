import {
	createFileRoute,
	Outlet,
	useLocation,
	useNavigate,
} from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { useCallback } from "react";
import { PageLoading } from "@/components/loading-states";
import { api } from "@/convex/_generated/api";
import { useNavigationEffect } from "@/hooks/use-navigation-effect";
import { useClientAuth } from "../lib/auth/client";
import {
	getOperatorAccessState,
	type OperatorAccessState,
} from "../lib/auth/operator";

export const Route = createFileRoute("/_authenticated")({
	ssr: false,
	component: AuthenticatedLayout,
	pendingComponent: PageLoading,
});

export function AuthenticatedLayout() {
	const { status } = useClientAuth();

	const isOperator = useQuery(
		api.users.isOperator,
		status === "authenticated" ? {} : "skip",
	);

	const access = getOperatorAccessState({ status }, isOperator);
	const navigate = useNavigate();
	const location = useLocation();

	const handleNavigate = useCallback(
		(options: {
			to: "/login";
			search: { redirect: string };
			replace: true;
		}) => {
			void navigate(options);
		},
		[navigate],
	);

	return (
		<AuthenticatedView
			access={access}
			location={{ pathname: location.pathname, href: location.href }}
			navigate={handleNavigate}
		>
			<Outlet />
		</AuthenticatedView>
	);
}

export function AuthenticatedView({
	access,
	location,
	navigate,
	children,
}: {
	access: OperatorAccessState;
	location: { pathname: string; href: string };
	navigate: (options: {
		to: "/login";
		search: { redirect: string };
		replace: true;
	}) => void;
	children: React.ReactNode;
}) {
	if (access === "loading") {
		return <PageLoading />;
	}

	if (access !== "authorized") {
		return <RedirectToLogin location={location} navigate={navigate} />;
	}

	return children;
}

function RedirectToLogin({
	location,
	navigate,
}: {
	location: { pathname: string; href: string };
	navigate: (options: {
		to: "/login";
		search: { redirect: string };
		replace: true;
	}) => void;
}) {
	useNavigationEffect(
		location.pathname !== "/login",
		navigate,
		{
			to: "/login",
			search: { redirect: location.href },
			replace: true,
		},
		{ triggerKey: location.href },
	);

	return <PageLoading />;
}
