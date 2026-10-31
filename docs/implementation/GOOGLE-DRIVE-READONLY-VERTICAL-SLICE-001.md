# Google Drive Read-Only Vertical Slice

**Project:** AIO Hub / Google Workspace  
**Service:** Google Drive  
**Mode:** READ_ONLY  
**Status:** API client and deterministic tests implemented; live OAuth and Google API verification pending.

## Implemented
- Google Drive API v3 `files.list` for file listing and metadata.
- `files.get` for authoritative metadata readback by file ID.
- Narrow OAuth scope: `https://www.googleapis.com/auth/drive.metadata.readonly`.
- Pagination support with bounded page size (1–1000).
- Explicit metadata field projection; file content is not downloaded.
- Access token supplied at runtime through an injected token provider. No credentials are stored in source.
- Readback fingerprint (SHA-256) detects metadata drift between observations.
- HTTP/API failures fail closed; mutation method always rejects.

## Metadata returned
ID, name, MIME type, modified time, size, web view link, and parent folder IDs. File contents, exports, edits, moves, deletes and sharing changes are out of scope.

## Security boundaries
- Token provider must obtain/refresh OAuth credentials securely and return the granted scope list. The client checks for the exact metadata-only scope before making a request.
- The user must consent to OAuth in a secure browser flow; never paste credentials or tokens into chat.
- SHA-256 fingerprint is an integrity comparison, not a Google digital signature or proof of user identity.
- A successful API response proves only that Google returned the requested metadata at that time. It does not establish exactly-once execution or permission for future mutations.
- Production evidence verifier must bind the authenticated Google principal, request, response and correlation ID into the AIO Hub evidence envelope.

## Live acceptance tests still required
1. Complete OAuth consent for the intended Google account with the metadata-only scope.
2. Verify granted scopes and authenticated principal.
3. List a controlled test folder and retrieve one file's metadata.
4. Read back the same file and compare the fingerprint.
5. Revoke consent or remove the scope and verify fail-closed behavior.
6. Confirm no file contents are downloaded and no write methods are invoked.

## Not claimed
No live Google account was accessed, no OAuth token was created, and no real Drive data was read in this implementation session. CI uses deterministic mocked HTTP responses.
