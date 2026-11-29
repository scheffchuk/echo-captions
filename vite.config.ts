import { createRequire } from "node:module";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, type Plugin } from "vite";

/**
 * `@elevenlabs/react`'s barrel re-exports `* from "@elevenlabs/client"`, which
 * pulls `livekit-client` (~400 KB of WebRTC/protobuf code) into the broadcast
 * chunk even though Echo only uses Scribe WebSocket transcription.
 * Resolve `@elevenlabs/react` directly to Scribe + its web microphone adapter.
 */
function elevenlabsScribeOnly(): Plugin {
	const VIRTUAL_ID = "\0elevenlabs-scribe-react";
	const rootRequire = createRequire(import.meta.url);
	const reactEntry = rootRequire.resolve("@elevenlabs/react");
	const reactDistDir = path.dirname(reactEntry);
	const reactPkgDir = path.resolve(reactDistDir, "..");
	const clientRequire = createRequire(reactEntry);

	const clientDistDir = path.dirname(
		clientRequire.resolve("@elevenlabs/client"),
	);

	const scribeReactPath = path.join(reactDistDir, "scribe.js");
	const scribeIndexPath = path.join(clientDistDir, "scribe/index.js");
	const scribeMicPath = path.join(clientDistDir, "scribe/microphone.js");

	const webScribeMicPath = path.join(
		clientDistDir,
		"platform/web/scribeMicrophone.js",
	);

	return {
		name: "elevenlabs-scribe-only",
		enforce: "pre",
		resolveId(source, importer) {
			if (source === "@elevenlabs/react") {
				return VIRTUAL_ID;
			}

			if (
				source === "@elevenlabs/client" &&
				importer?.startsWith(reactPkgDir)
			) {
				return scribeIndexPath;
			}

			return null;
		},
		load(id) {
			if (id !== VIRTUAL_ID) return null;

			return [
				`import { setScribeMicrophoneSetup } from ${JSON.stringify(scribeMicPath)};`,
				`import { webScribeMicrophoneSetup } from ${JSON.stringify(webScribeMicPath)};`,
				`setScribeMicrophoneSetup(webScribeMicrophoneSetup);`,
				`export { useScribe, AudioFormat, CommitStrategy, RealtimeEvents } from ${JSON.stringify(scribeReactPath)};`,
			].join("\n");
		},
	};
}

export default defineConfig({
	server: {
		port: 3000,
	},
	envPrefix: ["VITE_", "NEXT_PUBLIC_"],
	resolve: {
		tsconfigPaths: true,
	},
	plugins: [
		elevenlabsScribeOnly(),
		tanstackStart(),
		nitro(),
		viteReact(),
		tailwindcss(),
	],
});
