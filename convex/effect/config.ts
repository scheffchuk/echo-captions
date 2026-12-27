import { ConfigProvider, Effect, Layer } from "effect";
import { env } from "../_generated/server";

export const convexConfigLayer = Layer.unwrap(
	Effect.sync(() =>
		ConfigProvider.layer(
			ConfigProvider.fromEnvRecord({
				ELEVENLABS_API_KEY: env.ELEVENLABS_API_KEY,
				GOOGLE_APPLICATION_CREDENTIALS_JSON:
					env.GOOGLE_APPLICATION_CREDENTIALS_JSON,
				GOOGLE_CLOUD_PROJECT_ID: env.GOOGLE_CLOUD_PROJECT_ID,
			}),
		),
	),
);
