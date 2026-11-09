#!/bin/sh
# LendLoop n8n bootstrap — runs on every container start, idempotently:
#   1. fail fast if required secrets are missing
#   2. render credentials from env → import (encrypted at rest by n8n) → delete temp file
#   3. import the workflows from the repo (the repo is the source of truth)
#   4. publish (activate) the trigger workflows, then start n8n
set -eu
log() { echo "[lendloop-bootstrap] $*"; }

for name in N8N_ENCRYPTION_KEY LENDLOOP_EVENTS_SIGNING_KEYS LENDLOOP_CALLBACK_SIGNING_KEYS LENDLOOP_WEBHOOK_TOKEN LENDLOOP_CONVEX_SITE_URL; do
  eval "value=\${$name:-}"
  if [ -z "$value" ]; then
    log "missing required env var $name — run \`npm run setup\` to generate n8n/.env"
    exit 1
  fi
done

umask 077
tmp="$(mktemp -d)"
node /bootstrap/render-credentials.cjs > "$tmp/credentials.json"
n8n import:credentials --input="$tmp/credentials.json"
rm -rf "$tmp"
log "credentials provisioned from environment"

if [ "${LENDLOOP_SKIP_WORKFLOW_IMPORT:-false}" != "true" ]; then
  n8n import:workflow --separate --input=/workflows
  # n8n 2.x only runs *published* workflows — including the error workflow.
  for id in LendLoopNotify01 LendLoopOverdue1 LendLoopDueSoon01 LendLoopErrors01; do
    n8n publish:workflow --id="$id"
  done
  log "workflows imported and published"
else
  log "LENDLOOP_SKIP_WORKFLOW_IMPORT=true — keeping workflows as edited in the UI"
fi

exec n8n start
