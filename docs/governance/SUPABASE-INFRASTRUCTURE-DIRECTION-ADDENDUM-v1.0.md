# AIO DIGITAL OFFICE — SUPABASE INFRASTRUCTURE DIRECTION ADDENDUM v1.0

Status: CEO-DIRECTED INFRASTRUCTURE POLICY
Date: 2026-11-03
Applies to: AIO Digital Office, AIO Hub and module repository planning

## CEO direction

Supabase is the authorized database/backend platform direction for the AIO Digital Office ecosystem. Neon is excluded from current planning and execution because its license is expired and the CEO does not intend to renew it now.

This supersedes any earlier wording that could be interpreted as treating Neon as the intended database platform. No Neon provisioning, reconnection, renewal or migration work is in scope.

## Architectural application

1. Supabase may be used where a module requires database, authentication, storage, edge functions, realtime, vectors or other supported backend capabilities.
2. Do not assume every module must use one shared Supabase project or database. Determine isolation, tenant boundaries, data classification, security and operational ownership per module.
3. AIO Digital Office global governance defines standards and cross-module contracts; it does not automatically own or centralize all module data.
4. AIO Hub integrates modules through explicit APIs/contracts. Avoid direct cross-module database coupling.
5. AIO Money remains a separate product/repository and its Supabase usage, if any, must be assessed within its own boundary.
6. Supabase project selection, schema changes, migrations, Auth configuration, RLS policies, Storage policies, Edge Functions, keys and integrations require repository/module-specific design and evidence. Never expose service-role or secret keys in client code or source control.
7. Before any Supabase implementation, inspect the existing authorized Supabase projects and current state; do not create duplicate projects or change production data by assumption.
8. Any schema or security change must be documented, tested and independently read back. RLS must be designed for actual ownership/tenant access, not copied as a generic policy.
9. This direction authorizes Supabase as the platform choice; it does not authorize paid-plan upgrades, new spend, production deployment, broad data migration or irreversible changes.

## Repository organization impact

- Global repository blueprint: include Supabase platform standards, project registry, data ownership map, security baseline and module-to-project mapping.
- Each module repository: document whether Supabase is used, which project/environment it belongs to, schema ownership, APIs, RLS model and migration/test evidence.
- AIO Hub: own integration adapters and UX contracts, not every module's database schema.
- AIO Money: remain separate; do not merge its data domain into a shared AIO Digital Office database by default.

## Current execution evidence

This addendum records the CEO's infrastructure direction. No Supabase project was inspected, created, modified or connected in this repository-organization execution. No database schema, authentication, storage, function, policy or secret was changed.

## Status
- Supabase as authorized platform direction: RECORDED.
- Neon as excluded from current scope: RECORDED.
- Supabase project inventory and module mapping: PENDING.
- Supabase technical implementation: NOT PERFORMED.
- Production deployment: NOT AUTHORIZED.
