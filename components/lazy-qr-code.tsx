import { lazy, Suspense } from "react";

const LazyQRCodeSVG = lazy(() =>
	import("qrcode.react").then((mod) => ({ default: mod.QRCodeSVG })),
);

export function LazyQRCode({ value, size }: { value: string; size: number }) {
	return (
		<Suspense
			fallback={
				<div
					style={{ width: size, height: size }}
					className="animate-pulse rounded bg-muted"
					aria-hidden="true"
				/>
			}
		>
			<LazyQRCodeSVG value={value} size={size} />
		</Suspense>
	);
}
