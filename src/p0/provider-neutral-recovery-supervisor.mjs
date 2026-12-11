import { recoverUnknownDispatchAttempt } from "./provider-neutral-recovery-worker.mjs";

export async function runRecoverySupervisor({
  coordination,authorityEpoch,reconcilerId,authorizationRef,leaseMs,
  resolveAdapter,maxItems=25,concurrency=1
}) {
  if (typeof coordination?.listRecoverableDispatchAttempts!=="function")
    throw new TypeError("RECOVERY_DISCOVERY_METHOD_REQUIRED");
  if (typeof resolveAdapter!=="function") throw new TypeError("RECOVERY_ADAPTER_RESOLVER_REQUIRED");
  if (typeof authorityEpoch!=="string" || !authorityEpoch.trim() ||
      typeof reconcilerId!=="string" || !reconcilerId.trim() ||
      typeof authorizationRef!=="string" || !authorizationRef.trim() ||
      !Number.isSafeInteger(leaseMs) || leaseMs<=0 ||
      !Number.isSafeInteger(maxItems) || maxItems<1 || maxItems>100 ||
      !Number.isSafeInteger(concurrency) || concurrency<1 || concurrency>10)
    throw new TypeError("RECOVERY_SUPERVISOR_INPUT_INVALID");

  const candidates=await coordination.listRecoverableDispatchAttempts({authorityEpoch,limit:maxItems});
  if (!Array.isArray(candidates)) throw new TypeError("RECOVERY_DISCOVERY_RESULT_INVALID");
  const results=new Array(candidates.length);
  let cursor=0;
  const runOne=async()=>{
    while(true){
      const index=cursor++;
      if(index>=candidates.length)return;
      const candidate=candidates[index];
      if(!candidate?.attempt_id || candidate.authority_epoch!==authorityEpoch ||
          !["UNKNOWN","RECONCILING"].includes(candidate.state)){
        results[index]=Object.freeze({attemptId:candidate?.attempt_id??null,state:"SKIPPED",
          retryAllowed:false,reason:"DISCOVERY_CANDIDATE_BINDING_INVALID"});
        continue;
      }
      try{
        const adapter=await resolveAdapter(Object.freeze({...candidate}));
        results[index]=Object.freeze({...await recoverUnknownDispatchAttempt({
          coordination,attemptId:candidate.attempt_id,authorityEpoch,reconcilerId,
          authorizationRef,leaseMs,adapter
        })});
      }catch(error){
        results[index]=Object.freeze({attemptId:candidate.attempt_id,state:"UNKNOWN",
          retryAllowed:false,reason:typeof error?.code==="string"?error.code:"RECOVERY_SUPERVISOR_ITEM_FAILED"});
      }
    }
  };
  await Promise.all(Array.from({length:Math.min(concurrency,candidates.length)},()=>runOne()));
  const counts={discovered:candidates.length,committed:0,noEffect:0,unknown:0,skipped:0};
  for(const result of results){
    if(result.state==="COMMITTED")counts.committed++;
    else if(result.state==="NO_EFFECT")counts.noEffect++;
    else if(result.state==="SKIPPED")counts.skipped++;
    else counts.unknown++;
  }
  return Object.freeze({authorityEpoch,results:Object.freeze(results),counts:Object.freeze(counts)});
}
