import test from "node:test";
import assert from "node:assert/strict";
import handler,{createRecoveryOperationsHandler} from "../../api/recovery-operations.mjs";

function response(){
  return {headers:{},statusCode:null,body:null,
    setHeader(k,v){this.headers[k]=v;},
    status(code){this.statusCode=code;return this;},
    json(value){this.body=value;return this;}};
}
const config={issuer:"https://identity.example.invalid",audience:"aio-hub-recovery-monitor"};
const validPrincipal={verified:true,issuer:config.issuer,audience:config.audience,
  subject:"service:recovery-monitor",scopes:["aiohub:recovery-monitor:read"]};

test("recovery monitor default endpoint fails closed without configured DB and authenticator",()=>{
  const res=response();handler({method:"GET"},res);
  assert.equal(res.statusCode,503);
  assert.equal(res.body.code,"RECOVERY_MONITOR_NOT_CONNECTED");
  assert.equal(res.headers["Cache-Control"],"no-store");
});

test("recovery monitor accepts only GET",async()=>{
  const res=response();
  await createRecoveryOperationsHandler({...config,getSnapshot:async()=>({authority_epoch:"epoch-1",recent_attempts:[]}),authenticate:async()=>validPrincipal})({method:"POST"},res);
  assert.equal(res.statusCode,405);
  assert.equal(res.headers.Allow,"GET");
});

test("recovery monitor refuses to serve without a configured trusted authenticator",async()=>{
  const res=response();
  await createRecoveryOperationsHandler({...config,getSnapshot:async()=>({authority_epoch:"epoch-1",recent_attempts:[]})})({method:"GET"},res);
  assert.equal(res.statusCode,503);
});

test("recovery monitor rejects unverified, wrong-issuer, wrong-audience and under-scoped identities",async()=>{
  const unauthenticated=[
    {...validPrincipal,verified:false},
    {...validPrincipal,issuer:"https://attacker.invalid"},
    {...validPrincipal,audience:"another-service"},
    {...validPrincipal,subject:""}
  ];
  for(const principal of unauthenticated){
    let called=false;const res=response();
    await createRecoveryOperationsHandler({...config,authenticate:async()=>principal,
      getSnapshot:async()=>{called=true;return {authority_epoch:"epoch-1",recent_attempts:[]};}})({method:"GET"},res);
    assert.equal(res.statusCode,401);
    assert.equal(called,false);
  }
  // Authenticated but under-scoped: 403 (not 401), snapshot never called.
  let called=false;const res=response();
  await createRecoveryOperationsHandler({...config,authenticate:async()=>({...validPrincipal,scopes:[]}),
    getSnapshot:async()=>{called=true;return {authority_epoch:"epoch-1",recent_attempts:[]};}})({method:"GET"},res);
  assert.equal(res.statusCode,403);
  assert.equal(res.body.code,"RECOVERY_MONITOR_FORBIDDEN");
  assert.equal(called,false);
});

test("recovery monitor returns read-only snapshot only after trusted scoped authentication",async()=>{
  const snapshot={authority_epoch:"epoch-1",unknown_attempts:2,active_recovery_leases:1,
    max_recovery_generation:3,human_review_count:1,recent_attempts:[]};
  let requestedLimit,authRequest;
  const res=response();
  await createRecoveryOperationsHandler({...config,
    authenticate:async(request)=>{authRequest=request;return validPrincipal;},
    getSnapshot:async({limit})=>{requestedLimit=limit;return snapshot;}})({method:"GET"},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.source,"postgresql-read-only");
  assert.equal(res.body.snapshot,snapshot);
  assert.equal(requestedLimit,25);
  assert.equal(authRequest.method,"GET");
});

test("recovery monitor does not leak database errors and fails closed with 503",async()=>{
  const res=response();
  await createRecoveryOperationsHandler({...config,authenticate:async()=>validPrincipal,
    getSnapshot:async()=>{throw new Error("secret connection detail");}})({method:"GET"},res);
  assert.equal(res.statusCode,503);
  assert.equal(res.body.code,"RECOVERY_MONITOR_NOT_CONNECTED");
  assert.equal(JSON.stringify(res.body).includes("secret"),false);
});
