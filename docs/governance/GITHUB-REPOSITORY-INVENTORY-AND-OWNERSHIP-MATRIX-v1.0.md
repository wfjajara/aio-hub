# AIO DIGITAL OFFICE — GITHUB REPOSITORY INVENTORY & OWNERSHIP MATRIX v1.0

Status: DOCUMENTARY REGISTER IMPLEMENTED; technical ownership validation partial
Authority: CEO
Date: 2026-11-03

## Decision
One repository per independently governed module or product. AIO Digital Office is the ecosystem architecture/governance umbrella. AIO Hub is the central UX and orchestration surface, not the source-code parent of all modules. AIO Money remains independent.

## Verified accessible inventory
The connected GitHub account returned three repositories for owner wfjajara:

| Repository | Default branch | Evidence read | Assigned boundary |
|---|---|---|---|
| wfjajara/aio-hub | main | README.md and docs/README.md | Hub shell, navigation, command experience, module registry, orchestration integration, Hub-specific code |
| wfjajara/aiomoney | main | README.md (minimal title only) | AIO Money product domain only; deeper audit blocked by limited evidence |
| wfjajara/aio-prop-control-plane-dev | main | README.md and package.json | Prop Control Plane development implementation |

This is the inventory visible to the connected GitHub account for owner wfjajara, not proof that no repositories exist in other accounts or organizations.

## Ownership boundaries
- AIO Digital Office global: architecture, governance, repository catalog, standards, shared contracts, dependency policy and audit standards. It does not absorb module source code.
- AIO Hub: unified user experience, shell, navigation, executive workspace, module registry, orchestration integration and Hub-specific adapters.
- AIO Money: its own product source, business rules, data domain, release lifecycle and controls. It is not the umbrella or technical parent.
- AIO Prop: Prop-specific control plane, synchronization contracts and Prop workflows. The current repo is explicitly a development repo; no production status is inferred.

## Proposed module repositories — not created
| Proposed slug | Boundary | State |
|---|---|---|
| aio-second-brain | Knowledge, retrieval, memory services and module UI/API | PREPARED / NOT CREATED |
| aio-digitalops | DigitalOps workflows, automation and operations services | PREPARED / NOT CREATED |
| aio-product-factory | Product creation and replication factory | PREPARED / NOT CREATED |
| aio-agent-ecosystem | Agent registry, capability contracts and lifecycle | PREPARED / NOT CREATED |
| aio-security | Security policy, identity/authorization integrations, audit and risk controls | PREPARED / NOT CREATED |
| aio-decision-intelligence | Decision records, intelligence workflows and executive analytics | PREPARED / NOT CREATED |
| aio-integration-center | External connector adapters, integration contracts and sync observability | PREPARED / NOT CREATED |
| aio-sma | SMA-specific implementation; reconcile exact scope against approved specification first | PREPARED / NOT CREATED |

These are module repository candidates, not authorization to create standalone products, spend money or deploy.

## Shared code and integration policy
- Do not duplicate shared source implementations across repositories.
- Shared contracts may live in the global architecture repo or a dedicated shared-contracts repo after dependency analysis.
- No shared package repository is created by this decision.
- Cross-module APIs/events must be versioned, documented, authenticated and tested.
- No direct database coupling is presumed; no Neon connection is authorized.

## Audit findings and limitations
1. AIO Hub README confirms a dedicated private repo within AIO Digital Office and reserves CEO authority.
2. AIO Hub default branch is main; current orchestration work also exists on a separate feature branch. This review does not merge branches.
3. AIO Money README is minimal; a full source/domain audit cannot be completed from it alone.
4. AIO Prop package identifies Next.js 15.5.25 and React 19.1.1. README describes a Prop-specific control plane and read-only Google Sheets sync-status contract.
5. No repo was deleted, renamed, transferred or migrated. No code was moved.
6. No deployment, paid infrastructure, external integration, database connection or agent activation was performed.

## Completion state
- Accessible repository inventory: IMPLEMENTED / READBACK VERIFIED.
- AIO Hub boundary: DOCUMENTED / READBACK VERIFIED.
- AIO Money boundary: DOCUMENTED; deeper technical audit PENDING.
- AIO Prop boundary: DOCUMENTED from README/package; deeper technical audit PENDING.
- Missing repository blueprints: PREPARED.
- Global repo provisioning: BLOCKED; connected GitHub actions do not expose create-repository capability.
- Code migration: NOT AUTHORIZED / NOT PERFORMED.
