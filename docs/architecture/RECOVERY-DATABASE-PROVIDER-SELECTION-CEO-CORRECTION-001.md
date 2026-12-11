# Recovery Database Provider Selection — CEO Correction Addendum 001

**Date:** 2026-10-31  
**Authority:** CEO clarification in conversation  
**Status:** CORRECTION ACCEPTED — supersedes the paid-provider preference in Selection 001 for the current development phase.

## 1. Corrected decision principle

The CEO's priority is **a genuinely free option during development**, not São Paulo region, not a paid managed database, and not an early production-grade service.

Lifecycle:
1. Development now: $0 monthly, no paid subscription, no provisioning that creates billable usage, and no payment commitment.
2. Formal test phase: reassess based on test volume, durability, restore requirements, and network/security requirements.
3. Production: migrate to an appropriate paid plan only when production readiness is reached and the CEO separately approves the expense.

The earlier Crunchy Bridge Standard-4 recommendation is withdrawn as a current-phase recommendation. Crunchy Bridge Standard-4 is a paid service. Crunchy Bridge Hobby-0 is also paid (published reference USD 9/month), not free. Do not represent it as a free option.

## 2. Best zero-cost fit for the current PostgreSQL 18 development target

**Primary recommendation: run PostgreSQL 18 locally for development, and continue using ephemeral PostgreSQL 18 in CI for automated integration tests.**

Reasons:
- $0 hosting subscription and no cloud database resource.
- Keeps the development/test engine aligned with the existing PostgreSQL 18 integration test target.
- Avoids introducing a permanent hosted database, credentials, egress/firewall dependencies, idle-pausing surprises, or provider lock-in during early development.
- Local database can be disposable/recreated from migrations and synthetic fixtures. Do not store production data or real secrets in it.
- CI already provides verified PostgreSQL 18 integration test runs for this branch; this remains the authoritative repeatable automated integration environment.

A Docker-based PostgreSQL 18 local instance is an implementation option, not yet installed or configured by this addendum. No Docker command, package, container, or local machine state was changed.

## 3. Hosted free alternatives — caveats

| Provider | Free allowance / limitations found | PostgreSQL version | Decision for AIO Hub now |
| --- | --- | --- | --- |
| Supabase Free | $0; 500 MB DB per project; two free projects; project may pause after one week of low activity; no automatic backups on Free | Existing account project observed as PG17.6.1.155; no verified PG18 eligibility in current account | Possible hosted prototype only if PG17 is acceptable; not preferred for PG18-aligned development |
| Prisma Postgres Free | $0 forever; no credit card; 2 GB storage; 200,000 operations/month; up to 50 DBs; 10 pooled and 10 direct connections; no backups; scale-to-zero | PostgreSQL 17 explicitly | Not compatible with the current PG18 target without a deliberate version-policy change |
| Render Free Postgres | 1 GB; expires 30 days after creation; no backups; no managed pooler | Version not used to clear PG18 gate in this review | Reject for persistent development state; temporary experiments only |
| Crunchy Bridge Hobby | Lowest published Hobby reference is USD 9/month; no HA standby, no SLA, no PgBouncer on Hobby | PG15–18 supported | Not free; excluded for current phase |
| Neon | Explicitly excluded by CEO | — | Do not use or recommend |

Supabase Free official plan states 500 MB database per project, two free projects and inactivity pausing. Prisma's official Free tier states PostgreSQL 17, 2 GB, 200k operations, no backups and no card. Render's official free PostgreSQL database expires after 30 days and has no backups/pooling. Crunchy Bridge Hobby pricing starts at USD 9/month. Sources are linked in the companion conversation research; provider limits must be rechecked before any future selection.

## 4. Data durability and operational controls for free development

- Treat hosted free-tier databases as disposable development infrastructure, not as durable production state.
- Use synthetic/non-sensitive data only.
- Keep migrations and fixtures in Git as the reproducible source of truth.
- Export/backup any development data that is expensive to recreate; do not assume free providers supply backups.
- Never put credentials in source control or browser code.
- Use a dedicated restricted database user even in development where practical.
- Keep PG18 CI integration tests as a gate; if experimenting with PG17 hosted providers, explicitly label the version difference and do not claim PG18 parity.

## 5. Updated decision

For this phase, do not select or provision any paid provider. Prefer local PostgreSQL 18 + existing ephemeral PostgreSQL 18 CI. A hosted free database is optional only if the CEO later requests remote collaboration or shared dev data; Supabase Free is the leading candidate only if PostgreSQL 17 is acceptable, while Prisma Postgres Free is also PG17 and Render Free is time-limited.

No cloud resource, subscription, payment method, database, secret, environment variable, connection, migration, deploy, or production system was created or changed by this addendum.
