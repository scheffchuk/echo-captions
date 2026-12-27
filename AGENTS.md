<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->

# Learning more about Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.

## Required Context Docs

Read before changing product behavior, UI, or backend code:
- [`PRODUCT.md`](./PRODUCT.md) — product purpose, dual-surface principles, and anti-references.
- [`DESIGN.md`](./DESIGN.md) — visual tokens, typography, and component rules.
- [`SECURITY.md`](./SECURITY.md) — trust boundaries, `requireOperatorId` / `ownerId` invariants, and provider key rules.

## File-Path Boundaries

Architecture and runtime constraints are lifted into file paths and enforced by `oxlint.config.ts`:
- `*.server.ts` — server-only modules allowed to use Node built-ins and server secrets.
- `*.client.ts` — browser-only modules isolated from server imports and Node built-ins.
- `*.hot.ts` — allocation-free hot paths (pre-allocate buffers outside functions).
- `hooks/**` and `src/hooks/**` — home for external subscriptions, DOM observers, and browser/router effects; keep product UI routes and components effect-free.
- `env.server.ts` / `src/lib/env.ts` — validated environment boundaries (and `convex/effect/config.ts` for Convex runtime config).

When a bug class repeats, encode the invariant as a strict type, lint rule, path boundary, or test rather than adding prose notes here.

## Verification

Before declaring any task done:
1. Run `pnpm verify` (`tsc --noEmit`, `biome check .`, `oxlint --deny-warnings`, `vitest run`, `vite build`, `pnpm check:md`) and confirm exit code 0.
2. For UI changes, use `agent-browser` (`pnpm add -g agent-browser && agent-browser install`; run `agent-browser skills get core` before first use): open the dev server, snapshot, click through the changed flow, and verify zero console/runtime errors.
3. For changes touching `convex/` or auth, verify authorization coverage in `convex/authz.test.ts`.
