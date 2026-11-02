# SMA Runtime Validation v1.5 — Portable Evidence Package

Run: SMA-RUNTIME-2026-11-02-005
Branch: sma/continuous-sync-design-v1.0
Approved relationships: 50
Status: 50 PASS / 0 NOT_RUN / 0 FAIL / 0 BLOCKED
Local tests: 67/67 PASS across seven suites; all process exit codes zero
New relationship event readbacks: 18/18 PASS
Independent M06 security audit readbacks: 7/7 PASS
Approved matrix mutation: NO

Archive reconstruction:
```bash
cat parts/part-00.bin parts/part-01.bin parts/part-02.bin parts/part-03.bin parts/part-04.bin > SMA-Runtime-Evidence-Package-v1.5.tar.gz
sha256sum SMA-Runtime-Evidence-Package-v1.5.tar.gz
```

Expected archive size: 27,972 bytes
Expected SHA-256: 74a10a536e8178ed503352ec1ad8e95e79027f637031b20bb0c82992ec5e37b3

The five parts are immutable binary segments of the same archive. CI reconstructs the archive, verifies its SHA-256, extracts it, executes all 67 tests against canonical repository source, and independently checks the 50-relation report, 18 event readbacks, 7 M06 audit readbacks and 22 manifest entries.

Scope: isolated module and MVP runtime tests. No live external provider writes, production deployment, main merge, or Neon connection.
