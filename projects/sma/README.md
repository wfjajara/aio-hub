# SMA — Global Synchronization Package v1.0

Canonical SMA artifact package preserved in three ordered base64 transport segments:
- `package-chunks/part-000-009.b64`
- `package-chunks/part-010-019.b64`
- `package-chunks/part-020-025.b64`

Concatenate the three files in that order to reconstruct the base64 archive, decode it to `SMA-canonical-sync-package-v1.0.tar.gz`, then extract it. Verify the decoded archive SHA-256 against `SMA-SYNC-MANIFEST-v1.0.json`.

Source project: `sma-sistema-materializacao-artefatos`
Source sandbox: `sma-qa-framework-v1`
Release: `SMA-Relationship-Validation-v1.0-CEO-AUTHORIZED-2026-11-01`
Decision: `SMA-DEC-2026-11-01-MATRIX-001`
Coverage: 50 relations (P=8, T=37, C=5).
Runtime functional validation: PENDING.
Global architecture documents: DRAFT, pending CEO ratification.
Branch is isolated from `main`; no merge or production deployment is performed.
Original source files remain preserved in Vercel; this is an additive transport copy.
