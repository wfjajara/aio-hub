export async function adaptVercelNodeRequest(req) {
  const method = String(req.method ?? "GET").toUpperCase();
  const host = req.headers?.["x-forwarded-host"] ?? req.headers?.host ?? "localhost";
  const protocol = req.headers?.["x-forwarded-proto"] ?? "https";
  const url = new URL(req.url ?? "/", `${protocol}://${host}`);

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers ?? {})) {
    if (value === undefined) continue;
    headers.set(key, Array.isArray(value) ? value.join(", ") : String(value));
  }

  let body;
  if (method !== "GET" && method !== "HEAD") {
    const chunks = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    body = Buffer.concat(chunks);
  }

  return new Request(url, {
    method,
    headers,
    ...(body === undefined ? {} : { body, duplex: "half" })
  });
}
