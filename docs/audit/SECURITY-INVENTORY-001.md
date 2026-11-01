# AIO Universal Security Layer — Initial Security Inventory 001

- **Version:** 1.0
- **Date:** 2026-11-01
- **Status:** PRELIMINARY AUDIT / EVIDENCE-BOUNDED
- **Authority:** CEO approval of AIO Universal Security Layer v1.0
- **Coordinator:** AIO Central Orchestrator (digital role)
- **Scope:** Initial inventory of accessible GitHub, Vercel, Supabase and Dropbox project evidence
- **Change policy:** Additive audit record only; no application code, production data, credentials, infrastructure or access settings changed.

## 1. Executive summary

The first read-only inventory identified three GitHub repositories, two Vercel projects, one inactive Supabase project and project documentation/artifacts in Dropbox. Only the AIO Prop Control Plane repository contains a currently inspectable Next.js application. AIO Hub is a documentation-only scaffold; the AIO Money GitHub repository contains only a minimal README. HUMANOVA, AIO Money, AIO Prop Intelligence and AIO Second Brain have relevant Dropbox artifacts, but their active application source/runtime mappings were not established in this pass. No AIO Prop Trade source repository or Dropbox artifact was located by the initial searches.

No penetration test, destructive test, production request, secret decryption, deployment, code modification or infrastructure change was performed.

## 2. Inventory

| Project / system | Evidence found | Initial classification |
|---|---|---|
| AIO Hub | Private GitHub repository `wfjajara/aio-hub`; Vercel project `aio-hub`; latest inspected deployment READY with target unset; repository documents a documentation-only scaffold | GREENFIELD / NO APPLICATION RUNTIME VERIFIED |
| AIO Money | Public GitHub repository `wfjajara/aiomoney`, repository size 0, README only; project documentation exists in Dropbox | SOURCE CODE NOT AVAILABLE IN INSPECTED REPOSITORY |
| AIO Prop Intelligence / Control Plane | Private GitHub repository `wfjajara/aio-prop-control-plane-dev`; Next.js 15.5.25, React 19.1.1; Vercel project and preview deployment found; Dropbox contains architecture and prototype artifacts | APPLICATION SOURCE AVAILABLE; SECURITY REVIEW IN PROGRESS |
| HUMANOVA | Official project documentation and consolidation artifacts found in Dropbox; no matching GitHub repository among accessible repositories | DOCUMENTATION FOUND; APPLICATION SOURCE / RUNTIME NOT MAPPED |
| AIO Second Brain | Dropbox source matrix and working pack found; no matching GitHub repository among accessible repositories | DOCUMENTATION FOUND; APPLICATION SOURCE / RUNTIME NOT MAPPED |
| AIO Prop Trade | No matching GitHub repository or Dropbox result in the initial search | NOT LOCATED; SCOPE UNVERIFIED |
| Supabase | One project returned with status INACTIVE; security advisor returned an empty lint list | INACTIVE PROJECT; NOT PROVEN TO BE USED BY THE APPLICATIONS |

Accessible GitHub repositories returned for owner `wfjajara`: `aio-hub`, `aiomoney`, and `aio-prop-control-plane-dev`.

Vercel projects found: `aio-hub` and `aio-prop-control-plane-dev`. Both have SSO protection enabled for deployments except custom domains. Password protection and trusted-IP restrictions are disabled. The inspected domain lists contained only Vercel-managed domains; no custom domain was listed.

## 3. Findings — AIO Prop Control Plane

### SEC-AIO-001 — Neon endpoints embedded in application source
- **Preliminary severity:** HIGH / ARCHITECTURAL COMPLIANCE BLOCKER
- **Evidence:** `app/api/a2-session/[resource]/route.js`, `app/api/a2/[resource]/route.js`, `app/api/a2/status/route.js`, `app/api/auth/[...path]/route.js`, and `app/api/wave2-auth-closure/route.js`.
- **Observation:** These files contain hard-coded Neon Auth/Data API endpoint references and/or Neon-specific environment-variable fallbacks.
- **Impact:** The application source is configured to call Neon services, which conflicts with the standing CEO directive that Neon remain disconnected.
- **Required action:** Treat as a release blocker until the architecture is reconciled. Do not connect to Neon, inspect Neon credentials, or silently replace the backend. Obtain an approved target architecture, then remove or replace the references in a separately reviewed change.
- **Status:** OPEN / NOT REMEDIATED. No Neon connection was made during this audit.

### SEC-AIO-002 — No explicit global HTTP security-header policy found
- **Preliminary severity:** MEDIUM
- **Evidence:** `next.config.mjs` currently sets `poweredByHeader: false` only. The inspected repository root did not contain a Next.js middleware file.
- **Observation:** No explicit global CSP, HSTS, X-Content-Type-Options, frame policy, Referrer-Policy or Permissions-Policy was found in the inspected configuration.
- **Impact:** Browser-side defense-in-depth is not established by the inspected application configuration.
- **Required action:** Design a policy compatible with the real routes and dependencies; deploy first to preview, validate CSP reports and regression behavior, then request production approval.
- **Status:** OPEN / NOT IMPLEMENTED IN INSPECTED CONFIGURATION.

### SEC-AIO-003 — Side-effecting authentication diagnostic exposed as GET
- **Preliminary severity:** HIGH (preview scope; final severity pending runtime and access-control validation)
- **Evidence:** `app/api/wave2-auth-closure/route.js` exports GET, creates two test identities through the authentication service, performs tenant-binding RPCs, writes test profile/passport/outcome/lifecycle records, and returns diagnostic results. `app/page.js` invokes this route when the `wave2=auth-closure` query parameter is supplied.
- **Existing guard:** The route returns PREVIEW_ONLY when `VERCEL_ENV` is set and is not `preview`. Vercel SSO protection is enabled for the inspected deployment domains.
- **Impact:** A browser-triggerable GET can create accounts and mutate preview data. There is no application-level operator authorization or rate limit visible in the inspected route. Test records/accounts may persist.
- **Required action:** Replace with an explicit POST-only operator action, enforce a server-side authorization gate and anti-CSRF/origin policy, add rate limiting and idempotency, isolate test data, and define cleanup/retention. Preserve preview-only restrictions as a second control.
- **Status:** OPEN / NOT REMEDIATED. The endpoint was not invoked.

### SEC-AIO-004 — Canary endpoint can fan out external requests without visible throttling
- **Preliminary severity:** MEDIUM
- **Evidence:** `app/api/ops/canary/route.js`.
- **Observation:** Public GET handler accepts up to 20 samples and makes two upstream checks per sample (up to 40 outbound fetches per request). No application-level authentication or rate limiting is visible in the route.
- **Existing mitigation:** Vercel SSO protection is enabled for the inspected Vercel deployment domains.
- **Impact:** Repeated calls may consume function execution and upstream resources. The protection boundary should not rely only on the current Vercel hostname.
- **Required action:** Add server-side authorization or a dedicated monitor credential, bounded concurrency, distributed rate limiting, strict timeouts, and monitoring. Reassess CORS and custom-domain exposure.
- **Status:** OPEN / NOT REMEDIATED.

### SEC-AIO-005 — Wildcard CORS on API and diagnostic routes
- **Preliminary severity:** MEDIUM / CONTEXT-DEPENDENT
- **Evidence:** `app/api/a2/[resource]/route.js`, `app/api/a2/status/route.js`, `app/api/sync-status/route.js`, and `app/api/ops/canary/route.js` return `Access-Control-Allow-Origin: *`.
- **Observation:** Wildcard origins are configured on proxy/status routes, including routes that accept bearer authorization or expose operational status.
- **Impact:** Broadens the set of browser origins able to read responses where the caller can otherwise satisfy the endpoint's authentication requirements. This is not, by itself, proof of unauthorized access.
- **Required action:** Define intended browser clients and use an explicit origin allowlist where cross-origin access is required; keep public endpoints deliberately minimal; verify preflight and credential behavior.
- **Status:** OPEN / POLICY REVIEW REQUIRED.

### SEC-AIO-006 — Missing required Google service-account variables in inspected Vercel environment inventory
- **Preliminary severity:** MEDIUM / AVAILABILITY AND CONFIGURATION
- **Evidence:** `app/api/sync-status/route.js` requires `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_PRIVATE_KEY`; the README documents both as required. The inspected Vercel preview environment-variable listing showed only `AIO_PROP_APPS_SCRIPT_SECRET` and `AIO_PROP_APPS_SCRIPT_URL`, with no Google service-account variable names returned.
- **Impact:** If those variables are indeed absent from the deployed preview environment, the endpoint will fail closed with `STATUS_UNAVAILABLE`.
- **Required action:** Verify the intended deployment environment and variable names without decrypting or displaying secret values. Configure only after confirming the authorized data source and service-account permissions.
- **Status:** PENDING ENVIRONMENT READBACK. No secret values were retrieved.

### SEC-AIO-007 — Authentication cookie and tenant-isolation controls not independently verified
- **Preliminary severity:** UNKNOWN / REVIEW REQUIRED
- **Evidence:** `app/api/auth/[...path]/route.js` proxies authentication requests and forwards upstream Set-Cookie headers; `app/api/a2-session/[resource]/route.js` derives a session JWT and performs membership checks when a tenant identifier is present.
- **Observation:** Cookie attributes are controlled by the upstream auth service and were not verified. Database-level RLS/tenant isolation and RPC authorization were not independently inspected. Some tenant checks in the proxy are conditional on a tenant identifier being present in the request body.
- **Impact:** The application-layer code alone does not prove cookie hardening or complete tenant isolation.
- **Required action:** Inspect response cookie attributes in an authorized preview session; verify every RPC's server-side tenant enforcement and database policies; test cross-tenant read/write denial using isolated test identities.
- **Status:** PENDING. No authentication or cross-tenant test was executed.

## 4. Platform and repository controls

- Vercel SSO protection is enabled for all deployment domains except custom domains. No custom domain was listed in the inspected projects. Password protection and trusted IP controls are disabled.
- AIO Prop preview environment variables were listed without decrypting values. No secret values were requested or displayed.
- AIO Hub's Vercel environment-variable listing was empty.
- GitHub branch-protection endpoints returned HTTP 403 due to integration permission limits. Branch protection and ruleset enforcement therefore remain UNVERIFIED, not absent.
- AIO Hub repository README and technical inventory explicitly describe a documentation-only scaffold with no verified backend, authentication, database, CI workflow, or production runtime.
- AIO Money repository is public and currently contains only a minimal README in the inspected default-branch root. No application code was available for review.

## 5. Immediate remediation order

1. **P0 — Resolve Neon source-code conflict** against the standing CEO architecture decision; do not connect to Neon.
2. **P1 — Contain the side-effecting preview diagnostic**: POST-only, operator authorization, anti-CSRF/origin validation, rate limit, idempotency and cleanup.
3. **P1 — Restrict canary fan-out** and protect the route with operator/monitor authorization and rate limiting.
4. **P1 — Verify tenant isolation and auth cookie attributes** using a controlled preview test plan.
5. **P2 — Implement and validate global HTTP security headers** in preview.
6. **P2 — Reconcile CORS policy** with approved browser origins.
7. **P2 — Read back required Google service-account variable presence** without exposing values.
8. **P2 — Obtain GitHub branch-protection/ruleset evidence** through an integration with sufficient read permissions.

## 6. Explicit exclusions and limitations

- No connection to Neon was made. Neon credentials, projects and services were not accessed.
- No Supabase changes were made. The one listed Supabase project was INACTIVE; its empty security-advisor result is not a full audit.
- No production DAST, penetration test, brute-force test, load test or destructive test was performed.
- No secret values were decrypted or exposed.
- No production configuration, environment variable, domain protection, branch rule, database policy, application file or deployment was modified.
- HUMANOVA, AIO Money, AIO Prop Intelligence legacy artifacts and AIO Second Brain documentation were located in Dropbox, but their active runtime/source repositories have not yet been mapped.
- AIO Prop Trade was not located in the initial connected-source search.
- Findings are evidence-bounded to the inspected default-branch files and connected platform metadata. They are not a declaration that all project assets or environments have been exhaustively audited.

## 7. Completion state

| Control | State |
|---|---|
| Initial source inventory | IMPLEMENTED / READ-ONLY |
| AIO Hub documentary baseline | VERIFIED |
| AIO Prop source review | IN PROGRESS |
| Findings recorded | DRAFTED IN THIS REPORT |
| Application fixes | NOT IMPLEMENTED |
| Security tests | NOT EXECUTED |
| Independent verification | PENDING |
| Global AIO security completion | NOT COMPLETE |

**Acceptance rule:** No project may be marked SECURE or VERIFIED solely because it has a security document, an empty scanner result, SSO protection, or a successful build. Each control requires implementation evidence and a reproducible test.
