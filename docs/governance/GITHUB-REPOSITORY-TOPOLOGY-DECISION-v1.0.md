# AIO DIGITAL OFFICE — GITHUB REPOSITORY TOPOLOGY DECISION v1.0

Decision status: APPROVED ARCHITECTURAL DIRECTION — REPOSITORY PROVISIONING PARTIALLY PENDING
Decision authority: CEO
Date: 2026-11-03
Repository record: wfjajara/aio-hub
Branch: feat/aio-hub-durable-vertical-slice-001

## 1. Final decision

AIO Digital Office will use a modular multi-repository architecture (one repository per independently governed module or product), coordinated by a global AIO Digital Office architecture/governance repository.

It will NOT use:
- one giant repository containing all module implementations;
- AIO Digital Money as the repository or owner of all modules;
- one repository per user-facing screen or micro-feature;
- independent standalone dashboards/products where a module is intended to be native to AIO Hub.

## 2. Repository roles

### A. Global architecture and governance
Repository name: aio-digital-office
Status: NOT FOUND in the currently accessible repository inventory; creation/provisioning not available through the connected GitHub actions in this execution.

Purpose:
- global architecture and repository catalog;
- governance, standards, shared contracts and decision records;
- cross-module dependency map and integration specifications;
- release and compatibility policy;
- no absorption of every module's application source code.

### B. Module and product repositories

| Repository | Responsibility | Current status |
|---|---|---|
| aio-hub | Central command interface, unified workspace, navigation, module shell and orchestration integration | Existing: wfjajara/aio-hub |
| aio-prop-control-plane-dev | AIO Prop Control Plane / Prop implementation | Existing: wfjajara/aio-prop-control-plane-dev |
| aiomoney | AIO Money product and its own commercial/financial domain | Existing: wfjajara/aiomoney |
| aio-second-brain | Second Brain module implementation and services, exposed natively inside AIO Hub | Proposed; not found in accessible repository inventory |
| aio-sma | SMA module | Proposed; not found in accessible repository inventory |
| aio-digitalops | DigitalOps module | Proposed; not found in accessible repository inventory |
| aio-product-factory | Product Factory module | Proposed; not found in accessible repository inventory |
| aio-agent-ecosystem | Agent Ecosystem module | Proposed; not found in accessible repository inventory |
| aio-security | Security module | Proposed; not found in accessible repository inventory |
| aio-decision-intelligence | Decision Intelligence module | Proposed; not found in accessible repository inventory |
| aio-integration-center | Integration Center module | Proposed; not found in accessible repository inventory |

Names are repository slugs and may be refined through the global naming standard without changing the separation principle.

## 3. AIO Money boundary

AIO Money remains a separate product/repository. It does not become the umbrella repository, technical parent, or shared codebase for AIO Digital Office modules.
Its financial/operational domain, credentials, data, release lifecycle and governance remain separated according to its own approved governance.
AIO Digital Office may integrate with AIO Money through explicit contracts and authorized interfaces only; no automatic access or data sharing is implied.

## 4. AIO Hub boundary

AIO Hub is the central user experience and orchestration/command surface inside AIO Digital Office. It is not the parent source repository for every module.
It may contain:
- shell, navigation, dashboard and shared user experience;
- module registry and integration adapters;
- shared UI contracts and orchestration interfaces;
- AIO Hub-specific agents and services.

It must not absorb full source implementations of separately governed modules merely because they appear in its navigation.

A module may be delivered as a native AIO Hub experience while maintaining its own repository, release history, ownership boundary and test suite. This applies to AIO Second Brain: native in the AIO Hub experience does not require its source code to be merged into the AIO Hub repository.

## 5. Shared code and integration

Shared libraries/contracts may be published as versioned packages or maintained in a dedicated shared-platform repository after dependency and ownership analysis. Do not duplicate shared implementations across module repositories.
Cross-repository communication uses documented APIs/events/contracts, explicit authorization, version compatibility and auditable integration tests.
No direct database coupling is assumed.
No Neon connection is authorized by this decision.

## 6. Migration and preservation rules

- Do not delete, archive, rename, transfer, or overwrite existing repositories as part of this decision.
- Do not bulk-move existing source code without a file-level inventory, dependency analysis, history-preservation plan and CEO approval.
- Keep current repositories intact while the repository catalog and boundaries are formalized.
- The existing aio-hub feature branch and work remain in place.
- No new repository provisioning was performed by this record.

## 7. Current inventory evidence

Accessible GitHub repository inventory returned exactly these repositories:
- wfjajara/aio-hub (default branch main)
- wfjajara/aio-prop-control-plane-dev (default branch main)
- wfjajara/aiomoney (default branch main)

This is an inventory of repositories visible to the connected GitHub account, not a claim that no other repositories exist elsewhere.

## 8. Implementation sequence

1. Register this topology decision and repository matrix.
2. Create/provision the global aio-digital-office repository when an authorized repository-creation capability is available.
3. Add the global repository catalog and ownership map.
4. Audit each existing repository against its intended boundary.
5. Create missing module repositories progressively, only when module implementation is ready to be separated and provisioned.
6. Define shared contracts and integration adapters.
7. Move or split existing code only after explicit CEO approval and preservation plan.

## 9. Authority and exclusions

This decision resolves the architectural question: modular multi-repository, one repository per independently governed module/product, coordinated by AIO Digital Office.
It does not authorize production deployment, paid infrastructure, external integrations, repository deletion/transfer, or activation of agents.
CEO remains the sole final authority.

No Neon. No paid infrastructure. No production deployment. No agent activation.
