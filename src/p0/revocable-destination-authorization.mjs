/**
 * PostgreSQL-backed authorization-generation operations for SEC-REV-001.
 * The SQL migration owns the serialization/linearization point.
 */
export class RevocationConflictError extends Error {
  constructor(code) { super(code); this.name = "RevocationConflictError"; this.code = code; }
}

export async function revokeDestinationContract(pool, { contractId, expectedGeneration, changeReference }) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("POSTGRES_POOL_REQUIRED");
  if (typeof contractId !== "string" || !contractId.trim()) throw new TypeError("CONTRACT_ID_REQUIRED");
  if (!Number.isSafeInteger(expectedGeneration) || expectedGeneration < 1) throw new TypeError("EXPECTED_GENERATION_INVALID");
  if (typeof changeReference !== "string" || !changeReference.trim()) throw new TypeError("REVOCATION_REFERENCE_REQUIRED");
  try {
    const result = await pool.query(
      "SELECT aio_revoke_destination_contract($1::uuid,$2::bigint,$3::text) AS authorization_generation",
      [contractId, expectedGeneration, changeReference]
    );
    return Object.freeze({ contractId, authorizationGeneration: Number(result.rows[0].authorization_generation), approvalState: "REVOKED" });
  } catch (error) {
    if (/GENERATION_CONFLICT|NOT_FOUND|EXHAUSTED/.test(error.message)) {
      throw new RevocationConflictError(error.message);
    }
    throw error;
  }
}

export async function admitDestinationEffect(pool, {
  attemptId, contractId, contractVersion, contractSha256, authorizationGeneration
}) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("POSTGRES_POOL_REQUIRED");
  for (const [field,value] of Object.entries({attemptId,contractId,contractVersion,contractSha256})) {
    if (typeof value !== "string" || !value.trim()) throw new TypeError(`DESTINATION_ADMISSION_FIELD_REQUIRED:${field}`);
  }
  if (!/^[a-f0-9]{64}$/.test(contractSha256)) throw new TypeError("CONTRACT_DIGEST_INVALID");
  if (!Number.isSafeInteger(authorizationGeneration) || authorizationGeneration < 1) {
    throw new TypeError("AUTHORIZATION_GENERATION_INVALID");
  }
  const result = await pool.query(
    "SELECT aio_admit_destination_effect($1::uuid,$2::uuid,$3::text,$4::text,$5::bigint) AS admitted",
    [attemptId,contractId,contractVersion,contractSha256,authorizationGeneration]
  );
  return result.rows[0]?.admitted === true;
}
