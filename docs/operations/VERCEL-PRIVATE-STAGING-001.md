# AIO Hub — Vercel Private Staging Project Record

**Decision:** CEO approved Vercel as the initial private environment, without production deployment.  
**Execution date:** 2026-10-31  
**Status:** Vercel project created and Git-linked; no deployment created.

## Project identity

- Provider: Vercel
- Team: `wfjajara-2123's projects` (Hobby)
- Team ID: `team_5A7H2IP6U6IVxIiOWWhjrbjo`
- Project: `aio-hub`
- Project ID: `prj_dYSnX30M27XEf01BcLeE6W7Dw3pt`
- Git repository: `wfjajara/aio-hub`
- Link type: GitHub

## Access and deployment safeguards

- Vercel SSO protection: enabled for all deployment targets except custom domains.
- Preview deployments: disabled pending an explicit implementation-ready review.
- Production deployment: not performed.
- Latest deployment: none.
- Deployment inventory at verification: zero deployments.
- Custom domains: none.
- Password protection: disabled; access relies on Vercel SSO protection.
- No environment variables or secrets were created.
- No database, OAuth client, or external integration was provisioned.

## Verification evidence

After project creation, the Vercel project was read back by project ID/name. The Git deployment context independently showed the project linked to `wfjajara/aio-hub`. The deployment inventory query returned zero deployments. The project readback showed SSO protection enabled and no latest deployment.

## Important limitation

The Vercel project is a hosting configuration and repository link only. It is not a running application, does not establish a working runtime, and does not yet provide a callback URL for Google OAuth. Preview deployments remain disabled until the application has a valid runtime entry point and a separate readiness check is completed.

## Next implementation gates

1. Decide and implement the AIO Hub application/runtime entry point; the repository currently contains a P0 reference/test harness and documentation, not a finished web application.
2. Confirm the chosen framework and Node runtime version supported by the project. The project currently reports Node.js `26.x`; the repository CI uses Node.js 22. Do not assume this mismatch is harmless—ratify and align runtime versions before first build.
3. Add an explicit build and health-check path; test in CI before enabling preview deployments.
4. Enable preview deployments only after the CEO approves the first private preview build and the team confirms deployment protection.
5. Determine the exact preview HTTPS callback URL from the actual deployment, then implement Google OAuth with PKCE and the metadata-only Drive scope.
6. Keep production deployment disabled/out of scope until a separate CEO approval.

## Non-actions

No deployment, domain purchase, DNS update, production activation, secret creation, Google Cloud OAuth setup, or Google account consent occurred.
