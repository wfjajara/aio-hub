import os from "node:os";

const interfaces = os.networkInterfaces();
const exposed = Object.entries(interfaces).flatMap(([name, entries]) =>
  (entries ?? [])
    .filter((entry) => !entry.internal)
    .map((entry) => ({ name, address: entry.address, family: entry.family }))
);

if (exposed.length > 0) {
  console.error("FAIL: non-loopback network interfaces are visible to the test process.");
  console.error(JSON.stringify(exposed));
  process.exit(1);
}

console.log("PASS: test process sees no non-loopback network interface.");

const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 2000);

try {
  const response = await fetch("https://example.com", { signal: controller.signal });
  console.error(`FAIL: outbound network request unexpectedly returned HTTP ${response.status}.`);
  process.exitCode = 1;
} catch (error) {
  console.log(`PASS: outbound network probe was blocked (${error.cause?.code ?? error.name}).`);
} finally {
  clearTimeout(timeout);
}
