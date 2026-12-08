#!/usr/bin/env bash
# Publicação manual do servidor (mesma coisa que o GitHub Actions faz). Uso:
#   SUPABASE_ACCESS_TOKEN=... ./scripts/deploy-cx-api.sh
# Token: https://supabase.com/dashboard/account/tokens
set -euo pipefail
cd "$(dirname "$0")/.."
: "${SUPABASE_ACCESS_TOKEN:?Defina SUPABASE_ACCESS_TOKEN}"
deno check --no-lock supabase/functions/cx-api/index.ts
supabase functions deploy cx-api --project-ref fbqtyhahjfgfensquhsd --no-verify-jwt
echo "Teste rápido (esperado: 401):"
curl -s -o /dev/null -w "%{http_code}\n" https://fbqtyhahjfgfensquhsd.supabase.co/functions/v1/cx-api/session
