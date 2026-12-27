import { useEffect, useEffectEvent, useRef } from "react";

export function useNavigationEffect<Target>(
	shouldNavigate: boolean,
	navigate: (target: Target) => void,
	target: Target,
	options?: { once?: boolean; triggerKey?: string },
) {
	const once = options?.once ?? false;
	const triggerKey = options?.triggerKey;
	const hasNavigatedRef = useRef(false);

	const runNavigate = useEffectEvent(() => {
		navigate(target);
	});

	useEffect(() => {
		void triggerKey;

		if (!shouldNavigate) return;

		if (once && hasNavigatedRef.current) return;
		hasNavigatedRef.current = true;
		runNavigate();
	}, [once, shouldNavigate, triggerKey]);
}
