# Security & Threat Model — Echo Captions

Read this before modifying authentication, Convex queries/mutations/actions, public viewer routes, speech/translation provider integrations, or session lifecycle code.

## Trust Boundaries

1. **Public Audience Viewer (`/view/$slug`, `/display/$slug`)** — Unauthenticated, untrusted clients.
   - May read **only** published viewer-safe session metadata and caption segments for a known `slug`.
   - Must **never** receive operator credentials, `ownerId`, internal provider tokens, raw error stacks, or another session's data.
2. **Authenticated Operator (`/broadcast/$slug`, dashboard, session settings)** — Authenticated via `@convex-dev/auth` (`Scrypt` password credentials in `convex/auth.ts`).
   - Every operator mutation, query, and action **must** call `requireOperatorId(ctx)` (from `convex/lib/auth.ts`) and verify `session.ownerId === operatorId` before reading or mutating session state.
   - New account signups are gated by `internal.users.signupAllowed`—never bypass or weaken this check.
3. **External Speech & Translation Providers (Scribe / Google Translate)** — Paid, API-key-authenticated services invoked from Convex actions (`convex/scribe.ts`, `convex/lib/googleTranslate.ts`).
   - Provider API keys live strictly in Convex server environment variables (`convexConfigLayer`), never in `VITE_*` client bundles.
   - Short-lived Scribe tokens (`getScribeToken`) must only be issued to authenticated operators via `requireOperatorId(ctx)`.
4. **Public Error Edge (`atPublicEdge`)** — Wrap public Convex endpoints in `atPublicEdge` so internal error messages, secrets, or stack traces never leak to clients.

## Key Threats & Required Controls

| Threat | Control / Invariant |
| :--- | :--- |
| **IDOR / Cross-operator session hijack** | Every session/broadcast/glossary/keyterm read or write checks `session.ownerId === operatorId`. Never trust a client-supplied `ownerId` or `sessionId` without ownership verification. |
| **Unauthorized API spend (Scribe / Translate)** | `getScribeToken` requires operator auth; translation workpool jobs are enqueued only from authenticated operator commits; enforce explicit retry caps (`providerAttemptCount`) and input size limits. |
| **PII / PHI / PCI leakage in live transcripts** | Preserve `speechConfig.entityDetection` and `entityRedaction` settings across broadcasts and never log raw transcript text or detected entities to client telemetry or unredacted error reports. |
| **Privilege escalation via Convex functions** | Keep maintenance, cleanup, and privileged helper functions as `internalQuery` / `internalMutation` / `internalAction`. Never expose them as public `query` / `mutation` / `action`. |
| **Auth bypass or weak password changes** | Maintain minimum password length (≥8 chars), Scrypt hashing, and existing credential verification in `convex/auth.ts` and `convex/authz.test.ts`. |

## Security Verification Checklist

Before merging any change touching `convex/`, auth, or viewer routes:
- Run `pnpm verify` (including `convex/authz.test.ts` and `convex/lib/signupPolicy.test.ts`).
- Add or update an authorization test in `convex/authz.test.ts` for every new public Convex query, mutation, or action.
