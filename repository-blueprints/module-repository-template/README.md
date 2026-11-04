# AIO Module Repository — Starter Template

Blueprint status: PREPARED — NOT PROVISIONED

## Required README sections
1. Module identity and purpose
2. Ownership boundary and exclusions
3. Status and release channel
4. Architecture and component map
5. Supported API/event contracts
6. Dependencies on AIO Digital Office and AIO Hub
7. Data classification and security model
8. Local development and test commands
9. CI acceptance criteria and evidence
10. Versioning, compatibility and rollback
11. Digital-role responsibilities and CEO-reserved approvals

## Standard directories
- src/
- docs/architecture/
- docs/governance/
- docs/decisions/
- docs/operations/
- docs/audit/
- contracts/
- schemas/
- tests/
- .github/workflows/

## Required controls
Least privilege, deny-by-default external actions, no secrets in source control, append-only audit evidence where practical, isolated tests with command/environment/exit-code/log capture, explicit API compatibility tests, no automatic production deployment, and no Neon unless separately authorized.
