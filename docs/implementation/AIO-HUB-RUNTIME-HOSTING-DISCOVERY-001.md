# AIO Hub Runtime Hosting Discovery — OAuth Callback Prerequisite

**Control:** AUD9-02 / Google Drive OAuth  
**Review date:** 2026-10-31  
**Status:** DISCOVERY COMPLETE; HOSTING DECISION NOT RATIFIED  
**Scope:** Read-only account/project discovery only. No project, deployment, domain, DNS, or billing changes were made.

## Evidence observed

- The connected Vercel account exposes one Hobby team: `wfjajara-2123's projects`.
- That team currently reports one linked Git project: `wfjajara/aio-prop-control-plane-dev`.
- No linked Vercel project for `wfjajara/aio-hub` was present in the returned deployment context.
- The AIO Hub README states that runtime, backend, authentication, persistence, integrations, and deployment are not established and that stack decisions remain under review.
- The AIO Hub repository has no confirmed production HTTPS callback domain in the reviewed project root.

## Technical implication

A Google OAuth web client must use the exact callback URI served by the selected backend. Since AIO Hub has no confirmed runtime or callback domain, registering a web OAuth client now would require guessing and could create an unusable or insecure redirect configuration.

## Recommendation for CEO/CTO review

Evaluate Vercel as a candidate for a private preview/runtime because an account and team are available, but do not treat availability as approval or evidence that the AIO Hub repository is already connected.

Before any project creation or deployment, ratify:
1. Hosting provider and owning team.
2. Whether the first environment is private preview/staging only (recommended) or production.
3. Runtime framework and backend entry point.
4. Exact HTTPS callback origin and path.
5. Secret storage and database/token-encryption design.
6. Expected costs and any paid feature implications.

## Safe next technical work

While hosting is undecided, continue only provider-neutral OAuth implementation and deterministic tests: state/PKCE transaction validation, callback input validation, exact-scope checks, token-provider interface, and secure-storage interface. Do not implement a callback URL, exchange live authorization codes, store credentials, create Vercel projects, or deploy.

## Explicit non-actions

- No Vercel project was created or linked.
- No preview or production deployment was triggered.
- No domain was purchased, added, or modified.
- No DNS was changed.
- No Google Cloud OAuth client or credential was created.
- No user Google account was connected.
