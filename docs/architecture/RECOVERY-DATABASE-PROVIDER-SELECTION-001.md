# Recovery Database Provider Selection 001

**Date:** 2026-10-31  
**Decision status:** RECOMMENDATION PREPARED — CEO APPROVAL REQUIRED  
**Scope:** PostgreSQL provider comparison for AIO Hub Recovery Operations Monitor.  
**Constraints:** no provisioning, no secrets, no production, no Neon, no provider connection.

## 1. Executive recommendation

**Recommended candidate for CEO approval: Crunchy Bridge Standard-4 on AWS South America (São Paulo, sa-east-1).**

This is a conditional recommendation, not a provider selection or purchase approval. It is the best current fit against the hard requirements already adopted by the AIO Hub workstream:

- PostgreSQL 18 compatibility is explicitly documented by Crunchy Bridge.
- AWS São Paulo is listed as a supported region.
- Standard-4 includes PgBouncer and support; managed service documentation describes daily/WAL backups and point-in-time recovery.
- Crunchy Bridge supports private networking and team access controls.
- It avoids taking on the full database operations burden of self-managed RDS.

**Important cost caveat:** Crunchy Bridge publishes Standard-4 at USD 70/month in its AWS East reference price table, plus USD 0.10/GB/month storage. The provider explicitly says prices vary by region and storage. This is not a São Paulo quote. Obtain an exact sa-east-1 calculator quote, taxes, HA topology, and support terms before any purchase.

**Vercel network gate:** the existing Vercel team hosting aio-hub is on Hobby. Vercel documents dynamic outbound IPs by default; Static IPs require Pro or Enterprise, while Secure Compute/private VPC connectivity is Enterprise. Therefore, a strict database IP allowlist/private network cannot be assumed to work on the current Vercel plan. The Vercel plan/network decision is a separate CEO cost gate.

## 2. Existing environment evidence

Read-only account/project metadata was inspected; no environment variable values or secrets were read.

- Vercel team plan: Hobby.
- Vercel project: aio-hub, linked to wfjajara/aio-hub.
- Supabase organization plan: Free.
- Existing Supabase project: INACTIVE, AWS us-west-2, PostgreSQL 17.6.1.155.
- The existing Supabase project is not an approved AIO Hub database, is not PostgreSQL 18, and is not in São Paulo. Do not restore, upgrade, reuse or migrate it without a separate decision.
- AIO Hub's verified test target is PostgreSQL 18. Provider compatibility with PG18 is therefore treated as a hard gate unless the CEO explicitly changes that requirement.

## 3. Provider comparison

| Criterion | Crunchy Bridge | Amazon RDS for PostgreSQL | Supabase |
| --- | --- | --- | --- |
| PostgreSQL 18 | Explicitly supports PG18 | PG18.6 documented | PG18 availability not verified in current official platform docs; existing account project is PG17 |
| São Paulo region | AWS sa-east-1 listed | sa-east-1 listed | sa-east-1 listed |
| Managed operations | Fully managed PostgreSQL specialist | AWS managed database; more AWS configuration/operations | Integrated developer platform and managed Postgres |
| Read-only DB role | Native PostgreSQL roles/grants; enforce SELECT-only view grants | Native PostgreSQL roles/grants; enforce SELECT-only view grants | Custom PostgreSQL roles/grants supported; do not confuse dashboard Read-Only org role with DB role |
| Pooling | PgBouncer included in Standard tier | RDS Proxy is separate option/cost | Shared Supavisor transaction pooler; dedicated PgBouncer on paid plans |
| Backups / restore | Daily and WAL backups; PITR described as included | Automated backups, snapshots, PITR; retention configurable 0–35 days | Pro daily backups 7 days; PITR is paid add-on |
| Private networking | Private networking supported; exact topology/price to validate | VPC, security groups, RDS Proxy; strongest AWS-native controls | PrivateLink on Enterprise; project network restrictions support IP allowlists |
| Vercel serverless | Standard PgBouncer is compatible in principle; Vercel egress allowlist still a gate | Compatible with Node/Postgres driver; RDS Proxy/pooling and network egress require design | Best documented integration: shared transaction pooler for serverless/Vercel; prepared statements disabled |
| Published price reference | Standard-4: USD 70/month in AWS East, 1 core/4 GB/20k IOPS; storage USD 0.10/GB/month; São Paulo quote required | Region/class/storage/backup/IOPS/proxy/network billed separately; exact architecture quote required | Pro from USD 25/month; $10 compute credit; compute/egress/storage usage and PITR add-on may add cost |
| Fit for current PG18 gate | **PASS** | **PASS** | **NOT VERIFIED — do not select yet** |

## 4. Cost analysis — indicative, not a quote

### Crunchy Bridge

- Standard-4 reference: USD 70/month (AWS East published reference).
- Storage: USD 0.10/GB/month.
- Includes machine, hosting, backups, and pooling in the published pricing model.
- Exact São Paulo price, HA/standby configuration, support, taxes, and any network add-ons must be quoted.
- Hobby-0/1 are not recommended for durable operational state: no HA standbys, no PgBouncer, best-effort support/monitoring, and no SLA.

### Amazon RDS

Total cost is not just the instance. Model:
- DB instance hours and selected class.
- Allocated storage, provisioned IOPS/throughput if selected.
- Backup storage beyond included allowances and retained snapshots.
- RDS Proxy, if used.
- Data transfer, monitoring/logging, secrets manager, network components, and Multi-AZ topology.

AWS supports PostgreSQL 18 in São Paulo and IAM database authentication in that region. Use the AWS Pricing Calculator with the actual class and topology; no reliable all-in quote was established in this comparison.

### Supabase

- Pro plan starts at USD 25/month.
- Published Pro usage includes 8 GB database disk and 250 GB egress; compute is separately metered, with USD 10 monthly compute credits.
- Pro daily backups: 7 days.
- PITR add-on: approximately USD 100/month for 7-day retention, USD 200 for 14 days, USD 400 for 28 days, according to published pricing.
- Supabase Free is not suitable as the durable monitored database: the existing account project is inactive, PostgreSQL 17, and daily automatic backups are not included on Free.
- Do not upgrade or create a project during this selection step.

All amounts are USD, before tax and FX, and are subject to provider/region/usage changes.

## 5. Security assessment and minimum architecture

### Database identity and permissions

Create a dedicated login role only after provider approval, e.g. aio_recovery_monitor_ro, with:
- NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS.
- No ownership of tables, schemas, sequences or functions.
- CONNECT on the target database and USAGE only on a dedicated monitoring schema.
- SELECT only on a purpose-built view exposing monitor metadata.
- Explicitly revoke INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, CREATE, EXECUTE and all unneeded grants.
- No direct SELECT on dispatch payload, credentials, evidence blobs or unrelated operational tables.
- Keep the adapter's explicit BEGIN READ ONLY transaction as a second independent control.
- Validate effective privileges with negative write/DDL tests and inspect role inheritance/default privileges.

### Transport and network

- Server-side only; never connect from browser JavaScript.
- TLS with certificate and hostname verification (not merely opportunistic SSL).
- Restrict inbound database traffic to Vercel static egress IPs or private network.
- Vercel Hobby has dynamic outbound IPs. Vercel Static IPs require Pro/Enterprise; Secure Compute private VPC networking requires Enterprise.
- Set connection pool caps, statement timeout, idle transaction timeout, query bounds, and safe retry behavior.
- No public 0.0.0.0/0 database ingress as a shortcut.

### Application authentication

- Continue to require cryptographically verified identity with exact issuer, audience, expiry, subject and the aiohub:recovery-monitor:read scope.
- Keep the monitor endpoint fail-closed (503) until a trusted authenticator and database provider are configured and independently reviewed.
- Database role permissions remain the final containment boundary even if API authorization fails.

### Backups and restore

- Agree explicit RPO/RTO before purchase.
- Configure automated backups and PITR retention consistent with the recovery ledger's durability requirements.
- Encrypt backups, restrict restore permissions, and retain a separate export/backup outside the primary provider where feasible.
- Run a restore drill into an isolated non-production target and verify row counts, authority epoch, attempts, leases, and evidence references.
- Document that restoring a database does not prove exactly-once external delivery; external idempotency/readback remains a separate gate.

## 6. Vercel compatibility and network decision

Supabase publishes direct Vercel/serverless instructions: use the shared transaction pooler, disable prepared statements, keep the application-side pool small (start at one), and require SSL. This is the easiest Vercel integration path, but Supabase's currently documented PG18 availability is unverified, so it does not clear the current hard version gate.

Crunchy Bridge Standard-4 provides PgBouncer and is the best match for the verified PostgreSQL 18 requirement. Confirm connection mode and serverless pool behavior with a POC. Restrict database ingress using Vercel Static IPs (requires Pro/Enterprise) or Enterprise Secure Compute/private networking. Do not open the database to all internet sources.

AWS RDS can use PostgreSQL 18 in São Paulo, Multi-AZ and IAM database authentication. RDS Proxy can provide pooling and IAM-based authentication options, but the Vercel network path and added cost/complexity remain. With the current Vercel Hobby plan, do not assume stable outbound IP allowlisting or private VPC access.

## 7. Weighted assessment

Weights: PostgreSQL 18 / region 25%; security and least privilege 25%; backup/recovery 20%; Vercel compatibility 15%; cost/operational simplicity 15%.

- **Crunchy Bridge Standard-4: preferred candidate.** Clears PG18 and São Paulo gates; strong managed PostgreSQL, pooling, backups/PITR and private networking. Main disadvantages: likely higher monthly baseline than Supabase, exact São Paulo quote pending, and Vercel network tier decision pending.
- **Amazon RDS: strong alternative.** Clears PG18/São Paulo and IAM auth gates; most control and AWS-native networking. More configuration and cost complexity; Vercel network tier still required for strict allowlisting/private connectivity.
- **Supabase Pro: defer.** Best documented Vercel integration and attractive base cost; São Paulo and DB role grants are available. But PG18 support is not confirmed by current official platform material reviewed, and the user's existing project is PG17 in Oregon. Reconsider only after written confirmation of PG18 availability in sa-east-1 and a version-specific compatibility POC.

## 8. CEO approval gate — no action authorized by this report

No provider is selected, purchased, provisioned, connected, or approved for production by this document.

Required separate CEO decisions:
1. Approve or reject Crunchy Bridge Standard-4 in AWS sa-east-1 as the preferred non-production POC candidate.
2. Approve a maximum monthly USD budget after receiving the exact São Paulo quote (including storage, HA, backups, network and tax).
3. Decide whether to upgrade Vercel from Hobby to Pro for Static IPs, or pursue Enterprise Secure Compute/private networking, or reject this architecture.
4. Approve a non-production-only POC scope and test data policy.
5. Approve provisioning only in a later explicit command.

Until those decisions are made: no provisioning, no trial that creates billable resources, no secret creation, no environment variable changes, no database connection, no migrations, no production, no PR merge/deploy, no Neon.
