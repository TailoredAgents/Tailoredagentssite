# Vision worker

[Vision](../../docs/VISION_OPENCLAW.md) launches `vision.mjs` from the TA chat worker. This entry point runs the locked OpenClaw agent core with a private IPC channel and no listening port. From the repository root run `npm run vision:install` then `npm run vision:check` before local chat tests. Keep the script and nested installation with the web release. The following instructions apply only to the separate Gateway rehearsal.

## Persistent employee service

[Private service Blueprint](render-employee.yaml) creates one separately billed service with a 1 GB disk. Use only for the approved employee. Prepare a new random bearer credential and a private TLS key and certificate for `vision.internal` outside git. Provision `VISION_BOOTSTRAP` as base64 JSON with `binding` (the 64-character lowercase SHA-256 digest of the JSON workspace ID and user ID pair), `token` (32 random bytes in lowercase hex), `key` and `cert` (PEM). Rotate before expiry. Never put the private key on the TA web service. Never reuse a disk for another person.

The pinned Node executable runs [the launcher](employee-gateway.mjs). The native Gateway listens only on loopback. Its [service plugin](employee-plugin/index.mjs) owns the private, authenticated TLS listener and short-lived OpenClaw agent processes. A TLS client must supply the exact binding and credential. Only one event may be outstanding per session. The persistent home contains configuration, the binding and Gateway state. TA owns transcript and provider checkpoints. A restart invalidates in-memory sessions. Stop intake and settle work before a planned update. Deploy and verify this service independently of the website. Do not give it any TA database, user login or model credential.

Run `node apps/assistant-worker/employee-test.mjs` under the pinned Node 24 build with OpenSSL available to exercise the actual Gateway with a disposable home and test certificate. No customer record or network provider is involved.

## Isolated employee Gateway rehearsal

Run only with synthetic records in a disposable development environment. There is no web listener for employees, production startup command or provisioning path. The TA server never imports the Gateway package. The [fixture controller](../../lib/assistant/openclaw/store.ts) sits on the TA side and uses the current dashboard grant. The [plugin](plugin/index.mjs) has one read for a preselected fictional record. The [rehearsal](rehearsal.mjs) provides the simulated model and the private controller on loopback.

### Repeat locally

1. Install the repository's locked dependencies at the repository root. Use PostgreSQL 17 with an empty disposable database named `ta_openclaw_test`. Use a local role that can create schemas in this database. The [fixture](../../tests/assistant/openclaw-fixture.ts) uses a random schema and drops only that schema. Use a password on a multi-user host. Avoid shared or forwarded databases.
2. Set `TA_OPENCLAW_TEST_DATABASE_URL` in the test shell to a `postgresql://` URL for that database on `127.0.0.1` with no query parameters. Do not set a production database URL, model key or API credentials. Run the database tests from the repository root with the usual app Node version.
3. In the same dedicated environment, switch to Node **24.24.0** for the worker. Install the nested lockfile. Finish the CLI package initialization as the unprivileged build user before running with a read-only dependency tree.

```sh
# App shell, from the repository root
node node_modules/vitest/vitest.mjs run lib/assistant/openclaw/store.integration.test.ts

# Worker shell, from the same root with Node 24.24.0
npm ci --prefix apps/assistant-worker --ignore-scripts --no-audit --no-fund
node apps/assistant-worker/node_modules/openclaw/openclaw.mjs --version
npm --prefix apps/assistant-worker test
```

The normal run starts two independent Gateway processes as the current user. It checks device pairing, the actual model tool list, identity and cancellation. It cannot establish cross-account filesystem isolation. Both processes use disposable homes, workspaces and per-process tokens. The isolation check requires a single authorized delivery and zero legacy model requests. The subsequent [scripted conversation trials](../../tests/assistant/conversation-trials.ts) run C02–C06. They include a second session answering while a brief is held, a retry of one correction, an abort and a stale-result rejection. Timing includes the local harness. The responses and calendar data are scripted. The database suite also exercises [synthetic text delegation](../../tests/assistant/delegation-resource.ts) with an in-process request handler. Installation may need network access. No external inference service is needed.

### Additional Linux identity test

Use a disposable Linux test VM with a trusted Node installation and an immutable, reviewed checkout. The [Linux-only launcher](linux-isolation.mjs) needs privilege solely to assign distinct numeric UIDs, clear supplementary groups and set directory ownership. Use a clean environment and no Node preload. The launcher drops privileges before importing the application. Never run the Gateway, package manager or application as root. No Linux accounts are created or modified.

Provide the controller's non-root UID and two distinct unused non-root IDs reserved for this test. The matching GIDs must also be appropriate for test use. Put the loopback test URL in a controller-only file outside the checkout. Only the controller reads the file. The binary path, checkout and dependencies need to be readable and traversable by the test IDs. The following is the isolated test host entry point, run from the repository root with a trusted absolute Node path and variables set by the host.

```sh
env -i PATH=/usr/bin:/bin HOME="$CONTROLLER_HOME" TA_OPENCLAW_FIXTURE_URL_FILE="$URL_FILE" \
  /usr/bin/setpriv --bounding-set=-all,+setuid,+setgid,+chown --no-new-privs \
  "$NODE24" --conditions=react-server apps/assistant-worker/linux-isolation.mjs \
  "$CONTROLLER_UID" "$FIRST_UID" "$SECOND_UID"
```

Both workers must receive an access error when reading the other worker's configuration or the controller's private copy. The process test checks distinct UIDs and private directories on one host. Hosted transport, network isolation, remote backups and service administrators require their own assessment. Tear down the disposable host after a failed run, including any retained temporary state.

## Troubleshooting

- A missing schema or grant should fail the test. Use the exact database name and apply all migrations through the fixture. For parallel database suites provision enough PostgreSQL locks for concurrent schema creation and removal.
- Treat any extra model tools, missing run identity, ambiguous send or unsupported protocol as a failed rehearsal. Inspect the pinned package, manifest and the negotiated methods before changing configuration. Do not enable general execution or fallback providers.
- The controller recognizes the assigned job only by the private binding, current lease, instruction version and Gateway session and run. On a lost acknowledgement it reads saved history. It never reissues the prompt to obtain a cleaner response.
- See the [phase evidence and rollback](../../docs/OPENCLAW_PHASE_ZERO.md) for boundaries and untested cases. Keep real customer data, login credentials, model keys and private logs out of test evidence.

## Hosted rehearsal

[Vision rehearsal](../../.github/workflows/vision-rehearsal.yml) runs on the public repository's main branch for selected paths or a manual dispatch. It uses disposable GitHub-hosted runners, read-only checkout without persisted credentials, no production secrets and no runtime data uploads. The separate [iPhone workflow](../../.github/workflows/vision-iphone.yml) retains the unsigned, credential-free iPhone package for one day. [Simulator acceptance](../../.github/workflows/vision-simulator.yml) runs a signed-out navigation check on an ARM Mac. The Linux job runs the controller tests and fixed computer calculation against a private temporary PostgreSQL 17 container, then starts two unprivileged workers against a fresh database. PostgreSQL binds directly to loopback in the Linux host network with a random password so the fixture's server-side address check still applies. The Linux launcher requires OpenSSL. It uses pinned WSS for each Gateway and HTTPS for the simulated model and fictional read. It stops the first worker, removes local auth profiles from its synthetic agent database and compacts that database into a private snapshot, destroys its home, rotates the TLS certificate, token and device, restores into a clean home and rereads both histories with the model unavailable. Cleanup fails if either home or the temporary snapshot remains. The separate Mac job checks navigation policy and compiles an unsigned iPhone build. A successful run covers these fixtures only. It does not provision persistent employee workers, sign a phone build or establish live model quality.

Stop a rehearsal by cancelling its workflow run. Retire the job by removing the workflow. The disposable runner and its test records are discarded. Production routing is independent.

The loopback controller uses fictional accounting units. Each scripted assignment reserves 5,000 micros from a 25,000 micro workspace allowance under a database lock before a model dispatch. A completed scripted run costs zero. Incomplete runs keep the reservation until the fixture provider accounts for the exact operation, including during emergency stop. These numbers are test inputs. They confer no paid allowance. Real pricing, provider-side metering and a hosted budget are separate gates.
