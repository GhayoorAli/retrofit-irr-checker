#!/usr/bin/env bash
# Imports the SMTP credential and the reconciliation workflow into the local
# n8n container and activates it. Safe to run again after editing the workflow.
#
#   docker compose up -d n8n mailpit && pnpm n8n:setup
set -euo pipefail

WORKFLOW_ID="rtfReconcileWf01"
n8n() { docker compose exec -T n8n n8n "$@" 2>&1 | grep -viE "permissions .* too wide|error tracking disabled" || true; }

cd "$(dirname "$0")/.."

echo "→ Waiting for n8n"
for _ in $(seq 1 30); do
  curl -fs http://localhost:5690/healthz >/dev/null && break
  sleep 2
done

echo "→ Importing SMTP credential (Mailpit)"
n8n import:credentials --input=/workflows/credentials.local.json

echo "→ Importing workflow"
n8n update:workflow --id="$WORKFLOW_ID" --active=false >/dev/null
# Re-importing an active workflow makes n8n log a harmless "Active version not found"; keep only the result line.
n8n import:workflow --input=/workflows/retrofit-reconciliation.workflow.json | grep -E "^(Importing|Successfully)" || true

echo "→ Creating workflow history entry"
docker compose exec -T n8n node /workflows/scripts/ensure-workflow-history.cjs "$WORKFLOW_ID"

echo "→ Activating workflow"
n8n update:workflow --id="$WORKFLOW_ID" --active=true | grep -v "take effect\|restart n8n" || true

echo "→ Restarting n8n so the activation takes effect"
docker compose restart n8n >/dev/null
for _ in $(seq 1 30); do
  curl -fs http://localhost:5690/healthz >/dev/null && break
  sleep 2
done

echo "✓ n8n ready at http://localhost:5690, webhook: http://localhost:5690/webhook/retrofit-scenario-changed"
