# Audit and evidence register

Use this directory to preserve audit findings and remediation evidence without overwriting historical records.

Each finding should include a stable ID, severity, scope, source, observation, impact, owner role, required remediation, acceptance criteria, dependencies, status, and evidence links.

## Initial known blocker

`AUD9-01` — reservation and fencing for AIO Hub. Requirements and preliminary recommendations exist in the project records, but the concrete mechanism, ratified ADR, implementation, and proof are not yet established. Keep this blocker open until the required evidence is reviewed and accepted.

Keep `AUD9-02` separate. Do not merge it with AUD9-01; its destination-contract and owner-ratification dependencies are distinct.