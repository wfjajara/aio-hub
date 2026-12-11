# AIO Hub

AIO Hub is the command center within the AIO Digital Office. It is a dedicated, private repository for the Hub's architecture, governance contracts, technical decisions, and implementation work.

## Project status

- Repository: dedicated private repository; this branch contains application/runtime source, migrations, workflows and acceptance-test infrastructure.
- Canonical project: AIO Hub, within AIO Digital Office.
- Current workstream: AUD9-01 — reservation and fencing for coordinated execution.
- Runtime/test infrastructure: present in this feature branch; successful tests apply only to their recorded commits and environments.
- Production runtime, production deployment, live integrations and production operation: NOT ESTABLISHED by this branch-level evidence.

## Authority and boundaries

- The CEO retains approval authority for strategy, budget, legal/risk, external publication, permissions, and other reserved decisions.
- The Central Orchestrator remains the sole orchestration authority.
- Jarvis is an assistant interface; it does not replace the Orchestrator or approve critical actions.
- No production credentials, secrets, personal data, or live operational datasets belong in this repository.
- A document or repository commit is not authorization to deploy, incur spend, connect services, migrate data, or execute live operations.

## Repository map

- `docs/` — architecture, governance, contracts, and decision records.
- `docs/decisions/` — Architecture Decision Records (ADRs), including explicit status and approval state.
- `docs/operations/` — operational protocols, verification, and runbooks.
- `docs/audit/` — audit findings and evidence references.
- `schemas/` — versioned data contracts and schemas; only ratified schemas may be treated as normative.
- `tests/` — fixtures and tests; test results must identify the environment and evidence.

## Working rules

1. Preserve history; prefer additive, reviewable changes.
2. Distinguish proposed, drafted, approved, implemented, tested, and verified states.
3. Every technical decision must record its owner, rationale, alternatives, consequences, and approval state.
4. Fail closed when ownership, fencing, destination behavior, or execution outcome is uncertain.
5. Never claim a test, integration, deployment, or synchronization without recorded evidence.

## Initial scope (historical baseline)

The original repository-initialization commit established repository identity and documentation structure only. That statement describes the initial commit, not the current feature-branch tree. Subsequent feature-branch commits added application/runtime source, migrations, CI workflows and acceptance-test infrastructure. Their presence does not establish production deployment, production credentials, live integrations, or successful production operation.
