# Audit and evidence register

Use this directory to preserve audit findings and remediation evidence without overwriting historical records.

Each finding should include a stable ID, severity, scope, source, observation, impact, owner role, required remediation, acceptance criteria, dependencies, status, and evidence links.

## Initial known blocker

`AUD9-01` — reservation and fencing for AIO Hub. Requirements and preliminary recommendations exist in the project records, but the concrete mechanism, ratified ADR, implementation, and proof are not yet established. Keep this blocker open until the required evidence is reviewed and accepted.

Keep `AUD9-02` separate. Do not merge it with AUD9-01; its destination-contract and owner-ratification dependencies are distinct.

## Security audit register

- [AIO Universal Security Layer — Initial Security Inventory 001](SECURITY-INVENTORY-001.md) — preliminary, evidence-bounded inventory created 2026-11-01. Records initial repository/platform scope, AIO Prop Control Plane findings SEC-AIO-001 through SEC-AIO-007, remediation order, limitations and readback status. This is not a completion or security certification.

- [AIO Universal Security Layer — Security Inventory Addendum 001](SECURITY-INVENTORY-ADDENDUM-001.md) — additional AIO Prop CI/CD findings SEC-AIO-008 and SEC-AIO-009, including account-creating production E2E and dependency/security-gate consistency. Source review only; no workflow executed.
