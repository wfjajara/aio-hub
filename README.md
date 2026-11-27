# AIO Hub

Private institutional governance and authority repository for AIO Digital Office.

## Purpose

AIO Hub is the transversal institutional authority and intelligence layer of the AIO ecosystem. It maintains institutional mandates, policies, governance contracts, requirements, approval gates, human approvals, traceability, observability, and cross-ecosystem coordination.

AIO Hub is not the operational task dispatcher, Run scheduler, or execution orchestrator.

## Authority boundaries

- **CEO:** final human authority for reserved strategy, budget, legal/risk, external publication, sensitive permissions, production, and other reserved decisions.
- **AIO Hub:** institutional governance, mandates, policy, contracts, requirements, approval gates, auditability, and coordination.
- **Paperclip:** selected operational control plane for agent tasks, assignments, Runs, and execution tracking, within AIO-defined authority, scope, and permissions.
- **Specialized tools and agents:** perform bounded work under approved contracts and delegated permissions; they do not acquire institutional authority.
- **Ecosystem Portal:** provides entry and navigation; it does not independently grant permissions or replace source systems.

There must be one effective operational dispatcher for a given Run. Paperclip's operational role does not make it the institutional authority. AIO Hub's institutional role does not make it the operational dispatcher.

## Repository scope

- Institutional architecture and governance contracts.
- Authority and decision matrices.
- Requirements, policy, approval, and evidence gates.
- Agent/tool mandates and boundaries.
- Audit, traceability, observability, and decision records.
- Interface and integration contracts.
- Operational-control-plane boundary specifications.

Project-specific canonical records remain in their source systems. AIO Hub may index and coordinate access but must not silently replace them.

## Current status and limitations

This repository contains architecture, governance, decision, operations, audit, schema, and test materials. Their presence does not establish that a backend, dispatcher, authentication system, database, workflow runtime, integration, or production service is implemented or operational.

The AUD9-01 and AUD9-02 blockers recorded in the project architecture baseline remain subject to their own evidence-based closure. This README does not ratify an architecture version, freeze schemas, approve a technology stack, or declare implementation readiness.

## Working rules

1. Preserve history, IDs, original evidence, and version lineage.
2. Distinguish proposed, drafted, approved, implemented, tested, verified, and synced states.
3. Every technical decision records owner, rationale, alternatives, consequences, and approval state.
4. Fail closed when ownership, identity, authorization, fencing, destination behavior, or execution outcome is uncertain.
5. Do not claim tests, integrations, deployment, or synchronization without evidence tied to the exact commit and environment.
6. No production credentials, secrets, personal data, or live operational datasets belong in this repository.
7. No paid service, external integration, production deployment, or irreversible action is authorized by a repository commit alone.
