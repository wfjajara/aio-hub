/**
 * Provider-neutral adapter port contract.
 *
 * This module defines the minimum shape and safety declarations required of a
 * real destination integration. It does not implement network I/O, credentials,
 * authentication, destination-side fencing, or evidence authenticity.
 */
export const DESTINATION_ENFORCEMENT_MODES = Object.freeze([
  "DESTINATION_FENCING",
  "IDEMPOTENCY_AND_AUTHORITATIVE_READBACK",
  "MANUAL_ONLY"
]);

const REQUIRED_METHODS = Object.freeze(["execute", "readback", "verifyEvidence"]);

export function validateProviderAdapter(adapter) {
  if (!adapter || typeof adapter !== "object" || Array.isArray(adapter)) {
    throw new TypeError("PROVIDER_ADAPTER_OBJECT_REQUIRED");
  }
  for (const method of REQUIRED_METHODS) {
    if (typeof adapter[method] !== "function") {
      throw new TypeError(`PROVIDER_ADAPTER_METHOD_REQUIRED:${method}`);
    }
  }
  const { providerId, destinationId, operation, enforcementMode, supportsIdempotency } = adapter;
  for (const [field, value] of Object.entries({ providerId, destinationId, operation })) {
    if (typeof value !== "string" || !value.trim()) {
      throw new TypeError(`PROVIDER_ADAPTER_IDENTITY_REQUIRED:${field}`);
    }
  }
  if (!DESTINATION_ENFORCEMENT_MODES.includes(enforcementMode)) {
    throw new TypeError("PROVIDER_ADAPTER_ENFORCEMENT_MODE_INVALID");
  }
  if (typeof supportsIdempotency !== "boolean") {
    throw new TypeError("PROVIDER_ADAPTER_IDEMPOTENCY_DECLARATION_REQUIRED");
  }
  if (enforcementMode === "IDEMPOTENCY_AND_AUTHORITATIVE_READBACK" && !supportsIdempotency) {
    throw new TypeError("PROVIDER_ADAPTER_IDEMPOTENCY_REQUIRED");
  }
  return Object.freeze({
    providerId, destinationId, operation, enforcementMode, supportsIdempotency
  });
}

export function assertProviderAdapterCanDispatch(adapter, contract) {
  const capability = validateProviderAdapter(adapter);
  if (!contract || typeof contract !== "object") {
    throw new TypeError("DESTINATION_CONTRACT_REQUIRED");
  }
  if (capability.destinationId !== contract.destinationId ||
      capability.operation !== contract.operation) {
    throw new Error("PROVIDER_ADAPTER_CONTRACT_TARGET_MISMATCH");
  }
  if (capability.enforcementMode === "MANUAL_ONLY" ||
      contract.approvalState !== "APPROVED") {
    throw new Error("PROVIDER_ADAPTER_AUTONOMOUS_DISPATCH_BLOCKED");
  }
  if (capability.enforcementMode === "DESTINATION_FENCING" &&
      contract.fencingEnforcement !== "DESTINATION_ENFORCED") {
    throw new Error("PROVIDER_ADAPTER_FENCING_CONTRACT_MISMATCH");
  }
  if (capability.enforcementMode === "IDEMPOTENCY_AND_AUTHORITATIVE_READBACK" &&
      (!capability.supportsIdempotency ||
       contract.idempotencyScope === "NONE" ||
       contract.readbackAuthorityId === "NONE")) {
    throw new Error("PROVIDER_ADAPTER_READBACK_CONTRACT_MISMATCH");
  }
  return Object.freeze({ allowed: true, ...capability });
}
