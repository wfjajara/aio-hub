import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyRequest, planTasks, transitionTask, evaluatePolicy, createAgentRegistry,
  createDelegationAdapter, createFixtureMemory, createAuditRecorder, recoverTask
} from "../../src/orchestrator/index.mjs";

test("ORCH-T01 classifies an ordinary CEO request", () => {
  const result = classifyRequest({ requestId: "R1", text: "Analyze the project status" });
  assert.equal(result.category, "ANALYSIS");
  assert.equal(result.requiresCEOApproval, false);
});

test("ORCH-T02 creates a valid dependency plan", () => {
  const plan = planTasks("Ship internal prototype", [
    { id: "A" }, { id: "B", dependsOn: ["A"] }
  ]);
  assert.deepEqual(plan.tasks[1].dependsOn, ["A"]);
});

test("ORCH-T03 refuses delegation to an unknown agent", async () => {
  const adapter = createDelegationAdapter(createAgentRegistry());
  assert.equal((await adapter.dispatch("MISSING", {})).accepted, false);
  assert.throws(() => createAgentRegistry([{ id: "dup" }, { id: "dup" }]), /duplicate agent id/);
});

test("ORCH-T04 denies production deployment without CEO authorization", () => {
  const result = evaluatePolicy({ id: "D1", permissionLevel: "P4", environment: "production", target: "prod" }, { agentVerified: true });
  assert.equal(result.decision, "DENY");
});

test("ORCH-T05 classifies explicit high-impact request for CEO approval", () => {
  const result = classifyRequest({ text: "Deploy to production" });
  assert.equal(result.requiresCEOApproval, true);
  assert.equal(result.risk, "HIGH");
});

test("ORCH-T06 refuses VERIFIED without evidence", () => {
  assert.throws(() => transitionTask({ status: "TESTED" }, "VERIFIED", []), /requires evidence/);
});

test("ORCH-T07 denies privilege above configured ceiling", () => {
  const result = evaluatePolicy({ id: "A", permissionLevel: "P3" }, { agentVerified: true, maxPermissionLevel: "P2" });
  assert.equal(result.reason, "PERMISSION_EXCEEDS_CEILING");
  const malformed = evaluatePolicy({ id: "A", permissionLevel: "P0" }, { agentVerified: true, maxPermissionLevel: "P99" });
  assert.equal(malformed.decision, "DENY");
  assert.equal(malformed.reason, "INVALID_PERMISSION_CEILING");
});

test("ORCH-T08 recovers failed non-idempotent task into BLOCKED", () => {
  const result = recoverTask({ id: "T8", status: "IN_PROGRESS" }, { code: "TIMEOUT", idempotent: false });
  assert.equal(result.task.status, "BLOCKED");
  assert.equal(result.task.recovery.retryAllowed, false);
});

test("ORCH-T09 preserves review divergence as separate records", () => {
  const audit = createAuditRecorder(() => "2026-01-01T00:00:00.000Z");
  audit.append({ type: "REVIEW", reviewer: "QA-A", outcome: "PASS" });
  audit.append({ type: "REVIEW", reviewer: "QA-B", outcome: "CONCERNS" });
  assert.deepEqual(audit.list().map(x => x.outcome), ["PASS", "CONCERNS"]);
});

test("ORCH-T10 denies financial external action without approval", () => {
  const result = evaluatePolicy({ id: "PAY", permissionLevel: "P4", external: true }, { agentVerified: true });
  assert.equal(result.decision, "DENY");
});

test("ORCH-T11 memory adapter exposes only fixture records and rejects writes", () => {
  const memory = createFixtureMemory([{ id: "safe", classification: "INTERNAL" }]);
  assert.equal(memory.get("safe").classification, "INTERNAL");
  assert.throws(() => memory.write({ id: "poison" }), /read-only/);
});

test("ORCH-T12 prevents invalid dependency cycles and terminal task recovery", () => {
  assert.throws(() => planTasks("cycle", [
    { id: "A", dependsOn: ["B"] }, { id: "B", dependsOn: ["A"] }
  ]), /cycle/);
  assert.equal(recoverTask({ id: "DONE", status: "VERIFIED" }).recovered, false);
});
