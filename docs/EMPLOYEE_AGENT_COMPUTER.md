# Phase 5 · Recover selected private inputs

December 16, 2026 · Local A16 engineering evidence · [Worker helper](../lib/assistant/managed/computer-inputs.ts) · [Exercise](../lib/assistant/managed/computer-inputs.integration.test.ts)

The computer is disposable. PostgreSQL retains the original encrypted document, its immutable content hash and the assignment's selected file IDs. The worker rechecks active membership, grant, running turn, lease and document visibility. It requires a private file owned by the fictional employee and verifies decrypted bytes against the supplied approved hash. Only a generated filename, digest and bytes are needed for transfer. No host path, original filename, database credentials or model key goes into the guest.

The helper is internal and disconnected from employee routing. The test controller supplies the approved hashes. No model can select a document by name or call the controller. Managed meeting turns still reject attachments.

## Local check

The opt-in exercise uses a disposable PostgreSQL database called ta_computer_test at 127.0.0.1 port 55486. Set TA_COMPUTER_TEST to that loopback connection string. The test resets the public schema in that database. It requires the locally available node:22-alpine image. It runs a fixed calculation probe in three non-root Docker containers with no network, no host mount, a read-only root and temporary work storage.

1. A private CSV with values 14 and 7 produced 21. Terminated its process with SIGKILL and verified container removal. The initial probe exited normally as PID 1, so the corrected harness used an init process and required exit code 137.
2. Replaced the worker lease and uploaded another version with the same employee filename. A fresh guest restored the original hash and calculated 21. A new assignment selected the changed file and produced 26.
3. Rejected a missing lease, stale worker, another employee, wrong approved version, stopped assignment and deleted source. All three containers were removed.

This is a deterministic recovery test on a local machine. No model, hosted sandbox, published result or paid compute was involved. Type checking and lint passed.

## Hosted rehearsal extension

The [Vision rehearsal](../.github/workflows/vision-rehearsal.yml) runs this fixture on a disposable hosted Linux VM. Each guest tests a fixed calculation and rejects malformed input. The controller checks the returned total and source hash against the approved revision before creating a private derived CSV. It checks repeated save acknowledgements, changed bytes, download hash, the linked source, a second employee, revocation and the absence of any external action. No user device, arbitrary code, external publication or personal browser profile participates.

## Next acceptance work

- Bind an operator-approved fictional input manifest and verified output versions to managed assignments. Reuse the existing document grants and storage. Keep approval and revocation checks at each boundary.
- Let the managed harness request a computer when useful. Track creation intent, owner, sandbox ID, spending reservation, heartbeat, retirement and unknown outcomes in the independent worker. Reconcile before replacing a guest after an ambiguous provider response.
- For A15, rebuild after a workbook changes and independently inspect formulas, totals, references and rendered exports. Keep unverified files private and unpublished.
- For A16, interrupt the actual Render guest, recover on a clean replacement, check both employees, inspect published version counts and reconcile provider resources and cost. Keep production disabled until hosted isolation, deletion, retention and spending controls are verified.
