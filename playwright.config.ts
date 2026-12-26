import { defineConfig, devices } from "@playwright/test";

const APP_PORT = Number(process.env.E2E_APP_PORT ?? "4173");

const CONVEX_PORT = Number(process.env.E2E_CONVEX_PORT ?? "4177");

const APP_URL = `http://127.0.0.1:${APP_PORT}`;

const CONVEX_URL = `http://127.0.0.1:${CONVEX_PORT}`;

export default defineConfig({
	testDir: "./e2e",
	testMatch: "**/*.spec.ts",
	// Tests share a single deterministic local mock Convex server reset per test.
	fullyParallel: false,
	workers: 1,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 1 : 0,
	timeout: 45_000,
	expect: {
		timeout: 10_000,
	},
	reporter: process.env.CI
		? [["github"], ["html", { open: "never" }]]
		: [["list"], ["html", { open: "never" }]],
	use: {
		baseURL: APP_URL,
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
		video: "retain-on-failure",
	},
	projects: [
		{
			name: "chromium",
			use: {
				...devices["Desktop Chrome"],
				launchOptions: {
					args: [
						"--use-fake-device-for-media-stream",
						"--use-fake-ui-for-media-stream",
					],
				},
			},
		},
	],
	webServer: [
		{
			command: "pnpm exec jiti e2e/harness/run-mock-convex.ts",
			url: `${CONVEX_URL}/health`,
			reuseExistingServer: !process.env.CI,
			timeout: 30_000,
			stdout: "pipe",
			stderr: "pipe",
			env: {
				...process.env,
				E2E_CONVEX_PORT: String(CONVEX_PORT),
				E2E_CONVEX_HOST: "127.0.0.1",
			},
		},
		{
			command: `pnpm exec vite dev --host 127.0.0.1 --port ${APP_PORT} --strictPort`,
			url: `${APP_URL}/login`,
			reuseExistingServer: !process.env.CI,
			timeout: 60_000,
			stderr: "pipe",
			env: {
				...process.env,
				VITE_CONVEX_URL: CONVEX_URL,
			},
		},
	],
});
