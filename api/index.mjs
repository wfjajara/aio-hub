export default function handler(_request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.status(200).json({
    service: "aio-hub",
    status: "runtime-ready",
    message: "AIO Hub runtime foundation is online. Operational modules are not enabled."
  });
}
