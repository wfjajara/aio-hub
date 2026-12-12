# Audit and evidence register

Use this directory to preserve audit findings and remediation evidence without overwriting historical records.

Each finding should include a stable ID, severity, scope, source, observation, impact, owner role, required remediation, acceptance criteria, dependencies, status, and evidence links.

## Initial known blocker

`AUD9-01` — reservation and fencing for AIO Hub. Requirements and preliminary recommendations exist in the project records, but the concrete mechanism, ratified ADR, implementation, and proof are not yet established. Keep this blocker open until the required evidence is reviewed and accepted.

Keep `AUD9-02` separate. Do not merge it with AUD9-01; its destination-contract and owner-ratification dependencies are distinct.

## Structure review 2026-12-12

- [REVIEW-2026-12-12-STRUCTURE-AUDIT](REVIEW-2026-12-12-STRUCTURE-AUDIT.md) — inventário + auditoria multi-lente (estrutura/docs, git/CI/deps, código/produto) e revisão/estruturação P0/P1/P2; pendências vivas consolidadas em [`../operations/backlog.md`](../operations/backlog.md).

## Security inventory references

- [AIO Universal Security Layer — Initial Security Inventory 001](SECURITY-INVENTORY-001.md) — auditoria preliminar e limitada às evidências inspecionadas em 2026-11-01.
- [Security Inventory Addendum 001](SECURITY-INVENTORY-ADDENDUM-001.md) — achados adicionais de CI/CD; remediação e validação permanecem pendentes.
- [AIO Hub follow-up clarification — 2026-11-04](SECURITY-INVENTORY-AIO-HUB-FOLLOWUP-2026-11-04.md) — esclarece a diferença entre o snapshot histórico e as evidências posteriores da branch.
