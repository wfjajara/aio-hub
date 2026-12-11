# Google Workspace — First Provider Integration

**Project:** AIO Hub  
**Control:** AUD9-02 / P0  
**Status:** ADAPTER POLICY IMPLEMENTED; API TRANSPORT AND OAUTH NOT IMPLEMENTED  
**Initial provider:** Google Workspace

## Service boundaries
Treat Drive, Gmail and Calendar as distinct destinations:
- `google-workspace:drive`
- `google-workspace:gmail`
- `google-workspace:calendar`

Each service + operation requires its own approved DestinationContract and explicit minimum OAuth scopes. Do not request broad Workspace scopes by default.

## Default policy
- Default mode is READ_ONLY.
- Mutations require a separate approval object bound to the exact contract ID and operation.
- Scope absence blocks the operation.
- Readback and evidence verification are separate mandatory methods.
- No service may silently inherit another service's permissions.

## Transport still required
A production transport must implement:
1. OAuth 2.0 authorization-code flow with least-privilege scopes and secure token storage/refresh outside source control.
2. Google API client calls for the selected service and operation.
3. Destination-side idempotency where supported, plus authoritative readback.
4. Evidence provenance verification using Google response metadata and the authenticated principal.
5. Revocation/expiry handling and audit logging without logging access or refresh tokens.

## ChatGPT connector availability observed
A Google Calendar connector is available in this ChatGPT environment. No Google Drive or Gmail connector was found in the available tool list. This is separate from AIO Hub's own OAuth/API integration and does not establish that the user's Google account has authorized the AIO Hub application.

## Security gate
Do not ask the user to paste passwords, OAuth secrets, refresh tokens, service-account keys or recovery codes into chat. Use a secure OAuth consent flow and secret manager in the eventual deployment environment.

## Unresolved implementation decision
Choose the first concrete Workspace service and operation before creating provider-specific API transport. Suggested safe first slice: Drive read-only file listing/metadata, followed by Calendar read-only events, then Gmail read-only message metadata. Mutations remain disabled until individually approved and tested.
