#!/usr/bin/env bash
# Only on a fresh GitHub-hosted machine. No checkout credentials, secrets or external accounts.
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_OS" == Linux && "$PWD" == /tmp/tmp.* ]]
[[ -z "${DATABASE_URL:-}" && -z "${OPENAI_API_KEY:-}" ]]
private=$(mktemp -d)
name=ta-vision-$RANDOM-$RANDOM
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
echo "::add-mask::$POSTGRES_PASSWORD"
docker run -d --rm --name "$name" --network host -e PGPORT=55486 -e POSTGRES_PASSWORD \
  -e POSTGRES_DB=ta_openclaw_test -e POSTGRES_INITDB_ARGS=--auth-host=scram-sha-256 \
  postgres:17 -c listen_addresses=127.0.0.1 -c max_locks_per_transaction=512
trap 'docker rm -fv "$name" >/dev/null' EXIT
for i in {1..60}; do
  if docker exec "$name" pg_isready -h 127.0.0.1 -U postgres -d ta_openclaw_test >/dev/null; then break; fi
  sleep 1
done
url="postgresql://postgres:$POSTGRES_PASSWORD@127.0.0.1:55486/ta_openclaw_test"
case "$1" in
  controller)
    docker exec "$name" createdb -U postgres ta_assistant_chat_test
    PGPASSWORD="$POSTGRES_PASSWORD" ASSISTANT_CHAT_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55486/ta_assistant_chat_test \
      node node_modules/vitest/vitest.mjs run --maxWorkers 1 --testTimeout 20000 lib/assistant/chat.integration.test.ts
    docker exec "$name" createdb -U postgres ta_computer_test
    docker pull node:22-alpine
    export TA_COMPUTER_TEST=postgresql://postgres@127.0.0.1:55486/ta_computer_test
    PGPASSWORD="$POSTGRES_PASSWORD" TA_OPENCLAW_TEST_DATABASE_URL="$url" \
      node node_modules/vitest/vitest.mjs run --maxWorkers 1 --reporter verbose \
      lib/assistant/openclaw/store.integration.test.ts lib/assistant/managed/computer-inputs.integration.test.ts
    ;;
  workers)
    for uid in 55001 55002; do
      if getent passwd "$uid" || getent group "$uid"; then exit 1; fi
    done
    printf '%s' "$url" > "$private/url"
    chmod 600 "$private/url"
    chmod -R a+rX,go-w .
    # Only the built-in launcher starts privileged. Drop all extra groups and
    # privileges before importing packages or connecting to the fixture.
    sudo /usr/bin/env -i PATH=/usr/bin:/bin HOME="$private" TA_OPENCLAW_FIXTURE_URL_FILE="$private/url" \
      /usr/bin/setpriv --bounding-set=-all,+setuid,+setgid,+chown --no-new-privs \
      "$(command -v node)" --conditions=react-server apps/assistant-worker/linux-isolation.mjs \
      "$(id -u)" 55001 55002
    ;;
  *) exit 1 ;;
esac
