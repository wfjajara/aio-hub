/**
 * Google Workspace provider boundary for AIO Hub.
 *
 * This is a policy/adapter layer, not a Google API client. A production
 * transport must be supplied separately and must implement OAuth token
 * handling, Google API calls, and authoritative readback.
 */
export const GOOGLE_WORKSPACE_SERVICES = Object.freeze(["drive", "gmail", "calendar"]);
export const GOOGLE_WORKSPACE_MODES = Object.freeze(["READ_ONLY", "MUTATION_APPROVAL_REQUIRED"]);

const REQUIRED_TRANSPORT_METHODS = Object.freeze([
  "read", "mutate", "readback", "verifyEvidence"
]);

export function createGoogleWorkspaceAdapter({
  transport,
  service,
  operation,
  mode = "READ_ONLY",
  approvedContract,
  approval
}) {
  if (!transport || typeof transport !== "object") {
    throw new TypeError("GOOGLE_WORKSPACE_TRANSPORT_REQUIRED");
  }
  for (const method of REQUIRED_TRANSPORT_METHODS) {
    if (typeof transport[method] !== "function") {
      throw new TypeError(`GOOGLE_WORKSPACE_TRANSPORT_METHOD_REQUIRED:${method}`);
    }
  }
  if (!GOOGLE_WORKSPACE_SERVICES.includes(service)) {
    throw new TypeError("GOOGLE_WORKSPACE_SERVICE_UNSUPPORTED");
  }
  if (typeof operation !== "string" || !operation.trim()) {
    throw new TypeError("GOOGLE_WORKSPACE_OPERATION_REQUIRED");
  }
  if (!GOOGLE_WORKSPACE_MODES.includes(mode)) {
    throw new TypeError("GOOGLE_WORKSPACE_MODE_INVALID");
  }
  if (!approvedContract || approvedContract.approvalState !== "APPROVED" ||
      approvedContract.destinationId !== `google-workspace:${service}` ||
      approvedContract.operation !== operation) {
    throw new Error("GOOGLE_WORKSPACE_APPROVED_CONTRACT_REQUIRED");
  }
  if (mode === "MUTATION_APPROVAL_REQUIRED" &&
      (!approval || approval.status !== "APPROVED" ||
       approval.contractId !== approvedContract.contractId ||
       approval.operation !== operation)) {
    throw new Error("GOOGLE_WORKSPACE_MUTATION_APPROVAL_REQUIRED");
  }

  const requiredScopes = Array.isArray(approvedContract.requiredScopes)
    ? [...new Set(approvedContract.requiredScopes)]
    : [];
  if (requiredScopes.length === 0) {
    throw new Error("GOOGLE_WORKSPACE_EXPLICIT_SCOPES_REQUIRED");
  }

  const identity = Object.freeze({
    providerId: "google-workspace",
    destinationId: `google-workspace:${service}`,
    operation,
    mode,
    requiredScopes: Object.freeze(requiredScopes)
  });

  return Object.freeze({
    ...identity,
    async execute(input) {
      if (mode === "READ_ONLY") {
        return transport.read({ ...input, service, operation, requiredScopes });
      }
      return transport.mutate({
        ...input, service, operation, requiredScopes,
        approvalRef: approval.reference
      });
    },
    async readback(input) {
      return transport.readback({ ...input, service, operation, requiredScopes });
    },
    async verifyEvidence(evidence) {
      return transport.verifyEvidence({
        evidence, service, operation, requiredScopes,
        expectedAuthorityId: approvedContract.readbackAuthorityId
      });
    }
  });
}

export function assertGoogleWorkspaceScopesGranted(adapter, grantedScopes) {
  if (!adapter || adapter.providerId !== "google-workspace" ||
      !Array.isArray(adapter.requiredScopes) || !Array.isArray(grantedScopes)) {
    throw new TypeError("GOOGLE_WORKSPACE_SCOPE_CONTEXT_INVALID");
  }
  const granted = new Set(grantedScopes);
  const missing = adapter.requiredScopes.filter((scope) => !granted.has(scope));
  if (missing.length) {
    const error = new Error("GOOGLE_WORKSPACE_REQUIRED_SCOPE_NOT_GRANTED");
    error.code = "GOOGLE_WORKSPACE_REQUIRED_SCOPE_NOT_GRANTED";
    error.missingScopes = missing;
    throw error;
  }
  return true;
}
