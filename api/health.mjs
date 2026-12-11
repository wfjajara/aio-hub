const VERSION = "0.1.0";

export function healthPayload() {
  return {
    status: "ok",
    service: "aio-hub",
    version: VERSION,
    environment: process.env.VERCEL_ENV || "local",
    timestamp: new Date().toISOString()
  };
}

export default function handler(_request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.status(200).json(healthPayload());
}
