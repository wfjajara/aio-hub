# Google Drive OAuth — Secure Bootstrap Runbook

**Project:** AIO Hub  
**Provider:** Google Drive  
**Initial permission:** metadata read-only  
**Required OAuth scope:** `https://www.googleapis.com/auth/drive.metadata.readonly`  
**Status:** PREPARATION COMPLETE; account consent and live OAuth remain pending.

## 1. Non-negotiable security boundary

- Use OAuth 2.0 Authorization Code flow with PKCE (S256) for the user-facing application.
- Register an exact HTTPS redirect URI for the deployed backend. Do not use wildcard redirect URIs.
- Generate and validate cryptographically random `state` and PKCE verifier/challenge per authorization attempt.
- Validate `state` on callback; reject missing, expired, replayed or mismatched values.
- Exchange authorization code only on the backend. Never expose client secret or refresh token to browser JavaScript.
- Store refresh tokens encrypted in a managed secret store/database encryption layer; restrict access by service identity.
- Access tokens are short-lived and held only in server memory where practical. Never log tokens, authorization headers, codes, verifiers or client secrets.
- Request only the Drive metadata read-only scope. Do not request `drive`, `drive.readonly`, Gmail, Calendar or broad Workspace scopes.
- Handle consent denial, token expiry, revocation and insufficient scopes as fail-closed states.
- Provide disconnect/revoke and token deletion procedures before enabling production use.

## 2. Environment configuration contract

The eventual runtime will need these server-side configuration values. Values must be provisioned directly in the hosting platform's secret manager, not committed to Git and not pasted into ChatGPT:

- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET` (only if the selected OAuth client type requires it)
- `GOOGLE_OAUTH_REDIRECT_URI` (exact HTTPS callback)
- `GOOGLE_OAUTH_TOKEN_ENCRYPTION_KEY` (managed key reference preferred; never a source-controlled literal)
- `GOOGLE_OAUTH_ALLOWED_SCOPES` (fixed to the metadata-only scope for this vertical slice)

No production values are defined in this repository.

## 3. Google Cloud Console setup — pending user-controlled steps

1. Create or select the Google Cloud project that will own the AIO Hub OAuth application.
2. Enable Google Drive API.
3. Configure the OAuth consent screen, app name, support contact and authorized domains.
4. Choose the narrowest appropriate audience. If the app remains in Testing, add only the intended Google account as a test user and account for Google's test-mode refresh-token limitations.
5. Create an OAuth client appropriate to the actual backend architecture (web application only after the callback host is selected).
6. Register the exact HTTPS redirect URI supplied by the deployed backend.
7. Keep the client secret in the hosting provider's secret manager.
8. Review the consent screen and verify the only requested scope is `drive.metadata.readonly`.

Do not create a client with a guessed callback URI. The AIO Hub hosting/runtime and public callback domain have not yet been selected.

## 4. Authorization and callback acceptance criteria

- Authorization start binds state, PKCE challenge, exact client, redirect URI and exact scope set.
- Callback validates state and one-time authorization transaction before code exchange.
- Code exchange uses the same client and redirect URI and PKCE verifier.
- Returned scope set is parsed and checked; any missing or broader-than-approved scope is rejected pending review.
- Authenticated principal is identified using a trusted Google identity mechanism; do not infer identity from an email field supplied by the browser.
- Tokens are encrypted at rest; refresh token is not returned to the browser.
- Audit events record actor ID, OAuth client ID, granted scope names, timestamps and outcome, never token values.
- Disconnect revokes the Google grant when supported and deletes locally stored credentials.

## 5. Live Drive read-only acceptance sequence

1. User initiates consent from the deployed AIO Hub HTTPS origin.
2. User grants the metadata-only scope.
3. Backend verifies principal and granted scopes.
4. Backend lists metadata in a user-selected test folder (or a deliberately limited query).
5. Backend retrieves one file's metadata independently with `files.get`.
6. AIO Hub compares canonical metadata fingerprint and records evidence provenance.
7. Confirm file contents were not downloaded.
8. Confirm all mutation routes reject the request.
9. Revoke consent and confirm subsequent calls fail closed.

## 6. Required architecture decision before implementation

**Select the AIO Hub backend hosting/runtime and HTTPS callback domain.** This is a prerequisite for a valid OAuth web client and callback. Do not guess or register a placeholder URI. After the hosting target is selected, implement the callback handler, state/PKCE persistence, token exchange and encrypted token storage for that runtime.

## 7. Current verified status

- Drive API v3 read-only client: implemented with injected token provider.
- Exact metadata-only scope enforcement: implemented.
- Metadata listing and authoritative metadata readback: implemented.
- Mutation rejection: implemented and covered by tests.
- Google OAuth callback/token lifecycle: not implemented.
- Google Cloud project/API enablement/client registration: not verified.
- Live Google account consent and Drive read: not performed.
- No credentials or tokens are present in this repository.

## 8. Explicit exclusions

No file-content download, create, edit, move, delete, share, permission change, Gmail, Calendar, broad Drive access, deployment, or production activation is authorized by this runbook.
