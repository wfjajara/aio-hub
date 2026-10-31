import { createGoogleDriveEvidence } from "./google-drive-readonly-client.mjs";

export function createGoogleDriveMetadataTransport(client) {
  if (!client || typeof client.listFiles !== "function" ||
      typeof client.getFileMetadata !== "function" ||
      typeof client.readback !== "function" ||
      typeof client.mutate !== "function") {
    throw new TypeError("GOOGLE_DRIVE_READONLY_CLIENT_REQUIRED");
  }

  return Object.freeze({
    async read({ query, pageSize, pageToken, orderBy } = {}) {
      return client.listFiles({ query, pageSize, pageToken, orderBy });
    },

    async mutate() {
      return client.mutate();
    },

    async readback({ fileId, expectedMetadataSha256 } = {}) {
      return client.readback({ fileId, expectedMetadataSha256 });
    },

    async verifyEvidence({ evidence, expectedAuthorityId } = {}) {
      if (!evidence || evidence.authorityId !== expectedAuthorityId ||
          expectedAuthorityId !== "google-drive" ||
          typeof evidence.evidenceReference !== "string" ||
          !evidence.evidenceReference.trim() ||
          typeof evidence.fileId !== "string" ||
          !/^[a-f0-9]{64}$/.test(evidence.metadataSha256 ?? "")) {
        return { verified: false, reason: "GOOGLE_DRIVE_EVIDENCE_ENVELOPE_INVALID" };
      }
      const current = await client.readback({
        fileId: evidence.fileId,
        expectedMetadataSha256: evidence.metadataSha256
      });
      if (!current || current.verified !== true ||
          current.authorityId !== "google-drive" ||
          current.file?.id !== evidence.fileId ||
          current.metadataSha256 !== evidence.metadataSha256) {
        return { verified: false, reason: "GOOGLE_DRIVE_METADATA_READBACK_MISMATCH" };
      }
      return {
        verified: true,
        authorityId: "google-drive",
        evidenceReference: evidence.evidenceReference,
        sha256: evidence.metadataSha256,
        fileId: evidence.fileId
      };
    },

    createEvidence(fileMetadata, evidenceReference) {
      if (typeof evidenceReference !== "string" || !evidenceReference.trim()) {
        throw new TypeError("GOOGLE_DRIVE_EVIDENCE_REFERENCE_REQUIRED");
      }
      return Object.freeze({
        ...createGoogleDriveEvidence(fileMetadata),
        evidenceReference: evidenceReference.trim()
      });
    }
  });
}
