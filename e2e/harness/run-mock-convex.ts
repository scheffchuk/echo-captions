import { startMockConvexServer } from "./mock-convex-server";

const port = Number(process.env.E2E_CONVEX_PORT ?? "4177");

const host = process.env.E2E_CONVEX_HOST ?? "127.0.0.1";

const handle = await startMockConvexServer(port, host);

console.log(`[e2e-mock-convex] listening on ${handle.url}`);

const shutdown = () => {
	void handle.close().finally(() => {
		process.exit(0);
	});
};

process.on("SIGINT", shutdown);

process.on("SIGTERM", shutdown);
