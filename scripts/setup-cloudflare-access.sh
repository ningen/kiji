#!/usr/bin/env bash
set -euo pipefail

APP_NAME="kiji"
DOMAIN="kiji.nngn.dev"
SESSION_DURATION="720h"
ALLOWED_EMAIL="ningen361@gmail.com"

ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --account-id)
      ACCOUNT_ID="${2:-}"
      shift 2
      ;;
    --help|-h)
      cat <<'EOF'
Usage: ./scripts/setup-cloudflare-access.sh [--account-id <CLOUDFLARE_ACCOUNT_ID>]

Sets up Cloudflare Zero Trust Access for kiji.nngn.dev:
  1. Ensures a One-time PIN (onetimepin) identity provider exists
  2. Creates an Access policy allowing only ningen361@gmail.com
  3. Creates (or reuses) the Self-Hosted Access application for kiji.nngn.dev
  4. Prints CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD to set via `void secret put`
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if ! command -v cf >/dev/null 2>&1; then
  echo "Error: 'cf' CLI is required." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Error: 'node' is required." >&2
  exit 1
fi

if ! cf auth whoami >/dev/null 2>&1; then
  echo "Error: Not logged in to Cloudflare CLI. Run 'cf auth login'." >&2
  exit 1
fi

if [[ -z "$ACCOUNT_ID" ]]; then
  ACCOUNTS_JSON="$(cf accounts list)"
  ACCOUNT_ID="$(
    printf '%s' "$ACCOUNTS_JSON" | node -e '
      const fs = require("fs");
      const parsed = JSON.parse(fs.readFileSync(0, "utf8"));
      const list = Array.isArray(parsed) ? parsed : (parsed.result || []);
      if (list.length === 1 && list[0]?.id) {
        process.stdout.write(list[0].id);
      } else {
        process.exit(1);
      }
    '
  )"
fi

export CLOUDFLARE_ACCOUNT_ID="$ACCOUNT_ID"

ORG_JSON="$(cf zero-trust organization get 2>/dev/null || true)"
TEAM_DOMAIN="$(
  printf '%s' "$ORG_JSON" | node -e '
    const fs = require("fs");
    const raw = fs.readFileSync(0, "utf8").trim();
    if (!raw) process.exit(0);
    const parsed = JSON.parse(raw);
    const obj = parsed.result || parsed;
    if (obj?.auth_domain) process.stdout.write(obj.auth_domain);
  '
)"

if [[ -z "$TEAM_DOMAIN" ]]; then
  echo "Zero Trust organization is not initialized yet." >&2
  exit 1
fi

IDPS_JSON="$(cf zero-trust identity-providers list)"
OTP_IDP_ID="$(
  printf '%s' "$IDPS_JSON" | node -e '
    const fs = require("fs");
    const parsed = JSON.parse(fs.readFileSync(0, "utf8"));
    const list = Array.isArray(parsed) ? parsed : (parsed.result || []);
    const otp = list.find((p) => p && p.type === "onetimepin");
    if (otp?.id) process.stdout.write(otp.id);
  '
)"

if [[ -z "$OTP_IDP_ID" ]]; then
  CREATED_IDP="$(cf zero-trust identity-providers create --body '{"name":"One-time PIN login","type":"onetimepin","config":{}}')"
  OTP_IDP_ID="$(
    printf '%s' "$CREATED_IDP" | node -e '
      const fs = require("fs");
      const parsed = JSON.parse(fs.readFileSync(0, "utf8"));
      const obj = parsed.result || parsed;
      if (!obj?.id) process.exit(1);
      process.stdout.write(obj.id);
    '
  )"
fi

# Reuse existing app if already created for kiji.nngn.dev
EXISTING_APPS="$(cf zero-trust access applications list)"
EXISTING_AUD="$(
  printf '%s' "$EXISTING_APPS" | node -e '
    const fs = require("fs");
    const domain = process.argv[1];
    const parsed = JSON.parse(fs.readFileSync(0, "utf8"));
    const list = Array.isArray(parsed) ? parsed : (parsed.result || []);
    const app = list.find((a) => a && a.domain === domain);
    if (app?.aud) process.stdout.write(app.aud);
  ' "$DOMAIN"
)"

if [[ -n "$EXISTING_AUD" ]]; then
  APP_AUD="$EXISTING_AUD"
else
  INCLUDE_JSON="[{\"email\":{\"email\":\"$ALLOWED_EMAIL\"}}]"
  POLICY_JSON="$(
    cf zero-trust access policies create \
      --name "${APP_NAME}-owner-allow" \
      --decision "allow" \
      --session-duration "$SESSION_DURATION" \
      --include "$INCLUDE_JSON"
  )"
  POLICY_ID="$(
    printf '%s' "$POLICY_JSON" | node -e '
      const fs = require("fs");
      const parsed = JSON.parse(fs.readFileSync(0, "utf8"));
      const obj = parsed.result || parsed;
      if (!obj?.id) process.exit(1);
      process.stdout.write(obj.id);
    '
  )"

  APP_BODY="$(
    node -e '
      const [name, domain, sessionDuration, policyId, idpId] = process.argv.slice(1);
      process.stdout.write(JSON.stringify({
        name,
        domain,
        type: "self_hosted",
        session_duration: sessionDuration,
        allowed_idps: [idpId],
        auto_redirect_to_identity: true,
        policies: [{ id: policyId, precedence: 1 }]
      }));
    ' "$APP_NAME" "$DOMAIN" "$SESSION_DURATION" "$POLICY_ID" "$OTP_IDP_ID"
  )"

  APP_JSON="$(cf zero-trust access applications create --body "$APP_BODY")"
  APP_AUD="$(
    printf '%s' "$APP_JSON" | node -e '
      const fs = require("fs");
      const parsed = JSON.parse(fs.readFileSync(0, "utf8"));
      const obj = parsed.result || parsed;
      if (!obj?.aud) process.exit(1);
      process.stdout.write(obj.aud);
    '
  )"
fi

cat <<EOF
CF_ACCESS_TEAM_DOMAIN=${TEAM_DOMAIN}
CF_ACCESS_AUD=${APP_AUD}
EOF
