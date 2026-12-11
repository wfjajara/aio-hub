import test from "node:test";
import assert from "node:assert/strict";
import {transitionDispatchAttempt,assertRetryAllowed} from "../../src/p0/dispatch-attempt-lifecycle.mjs";

const evidence={reference:"provider-readback://attempt-1",sha256:"a".repeat(64),authorityVerified:true};

test("intent can become unknown and must enter reconciliation",()=>{
  assert.equal(transitionDispatchAttempt("INTENT","UNKNOWN",{reason:"worker lost response"}).state,"UNKNOWN");
  assert.equal(transitionDispatchAttempt("UNKNOWN","RECONCILING",{reconciliationReference:"recon-1"}).state,"RECONCILING");
});

test("unknown outcome cannot be retried blindly",()=>{
  assert.throws(()=>assertRetryAllowed({state:"UNKNOWN"}),/RETRY_BLOCKED_UNTIL_AUTHORITATIVE_NO_EFFECT/);
  assert.throws(()=>assertRetryAllowed({state:"NO_EFFECT",authorityVerified:false,evidenceReference:"x"}),/VERIFIED_NO_EFFECT/);
});

test("only verified authoritative no-effect evidence permits retry",()=>{
  assert.equal(assertRetryAllowed({state:"NO_EFFECT",authorityVerified:true,evidenceReference:evidence.reference}),true);
});

test("terminal outcomes require a verified evidence reference and digest",()=>{
  assert.throws(()=>transitionDispatchAttempt("INTENT","COMMITTED",{}),/AUTHORITATIVE_OUTCOME_REFERENCE_REQUIRED/);
  assert.throws(()=>transitionDispatchAttempt("INTENT","COMMITTED",{...evidence,authorityVerified:false}),/OUTCOME_AUTHORITY_NOT_VERIFIED/);
  assert.equal(transitionDispatchAttempt("RECONCILING","COMMITTED",evidence).state,"COMMITTED");
});

test("terminal attempt cannot be reopened or changed",()=>{
  assert.throws(()=>transitionDispatchAttempt("COMMITTED","RECONCILING",{}),/TRANSITION_FORBIDDEN/);
  assert.throws(()=>transitionDispatchAttempt("NO_EFFECT","INTENT",{}),/TRANSITION_FORBIDDEN/);
});
