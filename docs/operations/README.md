# Operations and execution safety

This directory contains runbooks and operational procedures for AIO Hub.

## Non-negotiable execution controls

- The Central Orchestrator is the single orchestration authority.
- Reservation ownership must be authoritative and durable before coordinated work can be considered safe.
- Fencing must be enforced at persistence and at the dispatch boundary; a worker-local check is insufficient.
- A stale owner or stale fencing token must not dispatch.
- If destination-side fencing, idempotency, or authoritative outcome reconciliation is unavailable, uncertain outcomes remain `OUTCOME_UNKNOWN` / `RECONCILIATION_REQUIRED`; do not automatically retry.
- Loss of quorum, partition, uncertain lease/token state, or uncertain readback must fail closed.
- No production execution, external integration, secret, paid service, data migration, or deployment is authorized by this repository scaffold.

## Evidence standard

Every test or operational claim must identify the artifact/version, environment, command or procedure, timestamp, result, and retained evidence. A planned test is not an executed test; an executed test is not a verified production capability.