import { useAction, useMutation } from "convex/react";
import { createContext, type ReactNode, useContext, useRef } from "react";
import { api } from "@/convex/_generated/api";
import {
	type ScribeHookBaseOptions,
	type ScribeV3Handle,
	useScribeV3,
} from "@/hooks/use-scribe-v3";

type NativeCommands = ReturnType<typeof useNativeCommands>;

export type BroadcastCommands = {
	[Command in keyof NativeCommands]: (
		...args: Parameters<NativeCommands[Command]>
	) => ReturnType<NativeCommands[Command]>;
};

function useNativeCommands() {
	const start = useMutation(api.broadcasts.start);
	const resume = useMutation(api.broadcasts.resume);
	const stop = useMutation(api.broadcasts.stop);
	const abandon = useMutation(api.broadcasts.abandon);
	const heartbeat = useMutation(api.broadcasts.heartbeat);
	const acceptCommit = useMutation(api.captions.acceptCommit);
	const attachCommitMetadata = useMutation(api.captions.attachCommitMetadata);
	const syncSpeakers = useMutation(api.broadcasts.syncSpeakers);
	const getScribeToken = useAction(api.scribe.getScribeToken);

	return {
		start,
		resume,
		stop,
		abandon,
		heartbeat,
		acceptCommit,
		attachCommitMetadata,
		syncSpeakers,
		getScribeToken,
	};
}

const nativeAdapters = {
	useCommands: useNativeCommands,
	useScribe: useScribeV3,
};

type BroadcastAdapters = {
	useCommands: () => BroadcastCommands;
	useScribe: (options: ScribeHookBaseOptions) => ScribeV3Handle;
};

const BroadcastAdaptersContext =
	createContext<BroadcastAdapters>(nativeAdapters);

/** Internal transport seam; each mounted tree keeps the same hook adapters. */
export function BroadcastAdaptersProvider({
	adapters,
	children,
}: {
	adapters: BroadcastAdapters;
	children: ReactNode;
}) {
	const initial = useRef(adapters);

	if (initial.current !== adapters)
		throw new Error(
			"Broadcast hook adapters cannot change within a mounted tree",
		);

	return (
		<BroadcastAdaptersContext.Provider value={adapters}>
			{children}
		</BroadcastAdaptersContext.Provider>
	);
}

export function useBroadcastAdapters() {
	return useContext(BroadcastAdaptersContext);
}
