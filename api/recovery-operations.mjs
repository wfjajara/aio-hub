const unavailable = (response) => {
  response.setHeader("Cache-Control","no-store");
  response.setHeader("Content-Type","application/json; charset=utf-8");
  response.setHeader("X-Content-Type-Options","nosniff");
  response.status(503).json({status:"unavailable",code:"RECOVERY_MONITOR_NOT_CONNECTED",
    message:"Recovery monitor data source is not configured. No operational values are available."});
};

/**
 * The authenticator must cryptographically verify the bearer/session credential
 * against a trusted issuer/JWKS, exact audience, expiry and allowed algorithm.
 * Never implement it by trusting caller-supplied identity or forwarded headers.
 */
export function createRecoveryOperationsHandler({getSnapshot,authenticate,issuer,audience}={}) {
  return async function recoveryOperationsHandler(request,response) {
    response.setHeader("Cache-Control","no-store");
    response.setHeader("Content-Type","application/json; charset=utf-8");
    response.setHeader("X-Content-Type-Options","nosniff");
    if (request?.method!=="GET") {
      response.setHeader("Allow","GET");
      return response.status(405).json({status:"rejected",code:"METHOD_NOT_ALLOWED"});
    }
    if (typeof getSnapshot!=="function" || typeof authenticate!=="function" ||
        typeof issuer!=="string" || !issuer || typeof audience!=="string" || !audience) {
      return unavailable(response);
    }
    let principal;
    try { principal=await authenticate(request); }
    catch { return response.status(401).json({status:"rejected",code:"RECOVERY_MONITOR_AUTH_REQUIRED"}); }
    if (!principal || principal.verified!==true || principal.issuer!==issuer ||
        principal.audience!==audience || typeof principal.subject!=="string" ||
        !principal.subject || !Array.isArray(principal.scopes)) {
      return response.status(401).json({status:"rejected",code:"RECOVERY_MONITOR_AUTH_REQUIRED"});
    }
    if (!principal.scopes.includes("aiohub:recovery-monitor:read")) {
      return response.status(403).json({status:"rejected",code:"RECOVERY_MONITOR_FORBIDDEN"});
    }
    try {
      const snapshot=await getSnapshot({limit:25});
      if (!snapshot || typeof snapshot.authority_epoch!=="string" ||
          !Array.isArray(snapshot.recent_attempts)) return unavailable(response);
      return response.status(200).json({status:"ok",source:"postgresql-read-only",
        generated_at:new Date().toISOString(),snapshot});
    } catch { return unavailable(response); }
  };
}

/* Deliberately disabled until an approved DB and cryptographic authenticator are wired. */
export default function handler(_request,response) { return unavailable(response); }
