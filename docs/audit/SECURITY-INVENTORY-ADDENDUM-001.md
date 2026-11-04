# AIO Universal Security Layer — Security Inventory Addendum 001

- **Version:** 1.0
- **Date:** 2026-11-01
- **Status:** PRELIMINARY FINDINGS / APPEND-ONLY ADDENDUM
- **Parent record:** [SECURITY-INVENTORY-001.md](SECURITY-INVENTORY-001.md)
- **Scope:** Additional CI/CD review of AIO Prop Control Plane
- **Change policy:** Audit documentation only; no workflow or application code changed.

## SEC-AIO-008 — Main-branch CI executes account-creating browser tests against production
- **Preliminary severity:** HIGH
- **Evidence:** `.github/workflows/prc-wave1-browser-e2e.yml` and `scripts/prc-wave1-browser-e2e.mjs`.
- **Observation:** The workflow runs on pushes to `main`. Its push path polls the production Vercel URL, then runs the browser E2E script against that production URL. The script creates two new authentication accounts using `/api/auth/sign-up/email`, tests session behavior, signs out, and calls the production canary endpoint. The script does not delete the created accounts or otherwise clean up the test identities.
- **Impact:** Every qualifying main-branch push can create persistent test accounts in the production identity system. This is a state-changing production test and may pollute production user data, trigger account lifecycle events, consume quotas, or create operational noise. Sign-out is not account deletion.
- **Required remediation:** Stop account-creating E2E tests from running against production. Move full auth/browser E2E to isolated preview/staging with disposable data. Keep production checks read-only and non-mutating. If a narrowly scoped production synthetic test is later approved, use a dedicated isolated test tenant/account, strict allowlisting, idempotency, cleanup verification and explicit execution approval.
- **Status:** OPEN / NOT REMEDIATED. Workflow was inspected only; it was not triggered.

## SEC-AIO-009 — CI dependency installation and security-gate coverage are inconsistent
- **Preliminary severity:** MEDIUM
- **Evidence:** `package.json`, repository root listing, `.github/workflows/prc-wave1-browser-e2e.yml`, `.github/workflows/wave2-browser-e2e.yml`, and `.github/workflows/wave2-auth-e2e.yml`.
- **Observation:** The inspected repository root did not include a package lockfile. Workflows use `npm install` rather than `npm ci`. The main PR/push workflow does not run an explicit dependency audit, SAST, secret scan or license/policy scan. A separate branch-specific Wave2 auth workflow does run `npm audit --omit=dev --audit-level=high`, but this does not establish a consistent main-branch security gate. GitHub Actions are referenced by major tags such as `@v4`, not immutable full commit SHAs.
- **Impact:** Builds may resolve dependency versions differently over time, and the principal main-branch gate lacks consistent automated security checks. Mutable action tags also reduce supply-chain reproducibility.
- **Required remediation:** Commit and maintain the package lockfile; use `npm ci`; standardize dependency scanning, SAST and secret scanning on pull requests; pin third-party actions to reviewed full commit SHAs and automate controlled updates; preserve least-privilege workflow permissions.
- **Status:** OPEN / NOT REMEDIATED.

## Updated immediate priority

1. **P0:** Resolve the Neon source-code conflict in SEC-AIO-001 without connecting to Neon.
2. **P1:** Disable or redesign the production account-creating E2E path in SEC-AIO-008 before relying on the main-branch workflow as a production safety gate.
3. **P1:** Restrict the side-effecting preview diagnostic in SEC-AIO-003.
4. **P1:** Restrict canary fan-out in SEC-AIO-004.
5. **P1:** Verify tenant isolation and cookie attributes in SEC-AIO-007.
6. **P2:** Implement HTTP headers, CORS policy, environment readback and consistent CI security gates.

## Verification limits

This addendum is based on source review only. No workflow was run, no production endpoint was called, no test account was created, and no repository workflow or application file was modified.
