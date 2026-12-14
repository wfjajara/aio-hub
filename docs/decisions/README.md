# Architecture Decision Records

ADRs record material architecture choices. Each ADR must include:

- ID, title, version, status, owner, date, and scope;
- context and problem statement;
- decision and alternatives considered;
- consequences, risks, and rejected options;
- security, privacy, reliability, recovery, and operational implications;
- dependencies and migration/rollback considerations;
- evidence required to validate the decision;
- explicit ratification authority and approval record.

## ADRs in this directory

- `ADR-001-candidate-technology-evaluation.md` — candidate technology evaluation. **Status:** PRELIMINARY — NOT RATIFIED.
- `ADR-002-coordination-reservation-fencing.md` — coordination, reservation and fencing (renumbered from a duplicate `ADR-001` on 2026-12-13; sequential unique numbering per repo). **Status:** RATIFIED by CEO on 2026-12-13 (v1.0; implementation pending separate authorization).

Evidence packs and worksheets in this directory (`DIGITAL-CTO-01-...-evidence-pack.md`, `single-region-deployment-requirements-worksheet.md`) are inputs, not ADRs.

## Current decision state

- `ADR-CTO-001` — Stack and coordination protocol: existing draft; not ratified.
- `ADR-CTO-002` — Wave2 route remediation and test isolation: belongs to the separate AIO Prop Control Plane / Wave2 scope; it is not an AIO Hub implementation decision.
- `ADR-CTO-003` — Authentication and data architecture comparison: proposal; not ratified.
- AUD9-01 — Reservation and fencing: ADR-002 **ratified** by CEO on 2026-12-13; the concrete mechanism still needs implementation + evidence under separate authorization — blocker remains open until proven.

Do not copy or import implementation code from `aio-prop-control-plane-dev` or `aiomoney` as if it were AIO Hub code. Reuse requires explicit scope review and provenance.