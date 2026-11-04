# AIO DIGITAL OFFICE — REPOSITORY OWNERSHIP BOUNDARIES v1.0

Status: DOCUMENTED
Authority: CEO
Date: 2026-11-03

## Non-negotiable topology
- AIO Digital Office is the ecosystem architecture and governance umbrella.
- AIO Hub is the unified portal, command surface and orchestration integration point.
- Each independently governed module/product has its own repository.
- AIO Money is independent, not the parent of other modules.
- Native presentation inside AIO Hub does not require source-code co-location.
- Cross-module integration uses explicit, versioned contracts and authorized adapters.

## Ownership matrix
| Domain | Owns | Must not absorb |
|---|---|---|
| AIO Digital Office global | Architecture, governance, catalog, standards, shared contracts, dependency/release policies | Complete module/product implementations |
| AIO Hub | Shell, navigation, command experience, module registry, Hub adapters and shared UX contracts | AIO Money, Prop, Second Brain or other module domain source |
| AIO Money | Its product/business logic, data domain, APIs, releases and controls | AIO Hub or unrelated modules |
| AIO Prop | Prop Control Plane, ingestion/sync contracts and Prop workflows | Shared Hub shell or unrelated domains |
| AIO Second Brain | Knowledge/retrieval domain, services and interface | Hub shell or global governance |
| DigitalOps | Workflow, automation and operations domain | Global orchestration authority unless separately ratified |
| Product Factory | Product creation/replication domain | Independent venture source code |
| Agent Ecosystem | Agent registry, capability contracts and lifecycle | CEO authority or unrestricted execution |
| Security | Security controls, policy integrations, audit and risk services | Product-specific business ownership |
| Decision Intelligence | Decision intelligence and analytics | CEO decision rights |
| Integration Center | External adapters and connector contracts | Secrets or credentials in source control |
| SMA | SMA-specific domain; reconcile scope against approved spec | Other module domains |

## Controls
1. CEO remains the final human authority; digital roles are functional roles, not human appointments.
2. Preserve repository history and independent release lifecycle.
3. No rename, transfer, deletion, archive or bulk migration without explicit CEO authorization.
4. No shared database coupling by default.
5. No secrets, tokens, private keys or production personal data in source control.
6. Integrations require scope, permissions, data-flow, failure-mode and readback evidence.
7. A CI pass in one repository does not validate another repository.
8. Distinguish PROPOSED, PREPARED, CREATED, IMPLEMENTED, TESTED and VERIFIED.
9. No production deployment, paid infrastructure, Neon or agent activation is authorized.

This is a documentary boundary decision. It does not certify every implementation conforms; conformance requires repository-specific audits and independent readback.
