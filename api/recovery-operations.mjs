const unavailable = (response) => {
  response.setHeader("Cache-Control","no-store");
  response.setHeader("Content-Type","application/json; charset=utf-8");
  response.setHeader("X-Content-Type-Options","nosniff");
  response.status(503).json({status:"unavailable",code:"RECOVERY_MONITOR_NOT_CONNECTED",
    message:"Recovery monitor data source is not configured. No operational values are available."});
};

/** Factory for a read-only handler. The caller must inject an authorized snapshot provider. */
export function createRecoveryOperationsHandler({getSnapshot}={}) {
  return async function recoveryOperationsHandler(request,response) {
    response.setHeader("Cache-Control","no-store");
    response.setHeader("Content-Type","application/json; charset=utf-8");
    response.setHeader("X-Content-Type-Options","nosniff");
    if (request?.method!=="GET") {
      response.setHeader("Allow","GET");
      return response.status(405).json({status:"rejected",code:"METHOD_NOT_ALLOWED"});
    }
    if (typeof getSnapshot!=="function") return unavailable(response);
    try {
      const snapshot=await getSnapshot({limit:25});
      if (!snapshot || typeof snapshot.authority_epoch!=="string" ||
          !Array.isArray(snapshot.recent_attempts)) return unavailable(response);
      return response.status(200).json({status:"ok",source:"postgresql-read-only",
        generated_at:new Date().toISOString(),snapshot});
    } catch {
      return unavailable(response);
    }
  };
}

/* Deliberately disabled until a reviewed, authenticated database provider is wired. */
export default function handler(_request,response) { return unavailable(response); }
