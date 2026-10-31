import test from "node:test";
import assert from "node:assert/strict";
import handler,{createRecoveryOperationsHandler} from "../../api/recovery-operations.mjs";

function response(){
  return {headers:{},statusCode:null,body:null,
    setHeader(k,v){this.headers[k]=v;},
    status(code){this.statusCode=code;return this;},
    json(value){this.body=value;return this;}};
}

test("recovery monitor default endpoint fails closed without a configured data source",()=>{
  const res=response();handler({method:"GET"},res);
  assert.equal(res.statusCode,503);
  assert.equal(res.body.code,"RECOVERY_MONITOR_NOT_CONNECTED");
  assert.equal(res.headers["Cache-Control"],"no-store");
});

test("recovery monitor accepts only GET",async()=>{
  const res=response();
  await createRecoveryOperationsHandler({getSnapshot:async()=>({authority_epoch:"epoch-1",recent_attempts:[]})})({method:"POST"},res);
  assert.equal(res.statusCode,405);
  assert.equal(res.headers.Allow,"GET");
});

test("recovery monitor returns read-only snapshot from injected provider",async()=>{
  const snapshot={authority_epoch:"epoch-1",unknown_attempts:2,active_recovery_leases:1,
    max_recovery_generation:3,human_review_count:1,recent_attempts:[]};
  let requestedLimit;
  const res=response();
  await createRecoveryOperationsHandler({getSnapshot:async({limit})=>{requestedLimit=limit;return snapshot;}})({method:"GET"},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.source,"postgresql-read-only");
  assert.equal(res.body.snapshot,snapshot);
  assert.equal(requestedLimit,25);
});

test("recovery monitor does not leak provider errors",async()=>{
  const res=response();
  await createRecoveryOperationsHandler({getSnapshot:async()=>{throw new Error("secret connection detail");}})({method:"GET"},res);
  assert.equal(res.statusCode,503);
  assert.equal(JSON.stringify(res.body).includes("secret"),false);
});
