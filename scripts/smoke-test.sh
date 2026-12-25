#!/usr/bin/env bash
#
# Checks a running installation from the outside. It changes nothing.
#
# Usage: scripts/smoke-test.sh <site URL> <API URL>
#
#   ADMIN_EMAIL, ADMIN_PASSWORD   Also check signing in. The session is ended
#                                 again, and nothing secret is printed.

set -euo pipefail

if [[ $# -ne 2 ]]; then
  sed -n '3,9s/^# \{0,1\}//p' "$0" >&2
  exit 2
fi
site="${1%/}" api="${2%/}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

# check <name> <command...>: runs the command and reports the result.
check() {
  local name="$1"
  shift
  if "$@" >"$work/output" 2>&1; then
    printf 'ok      %s\n' "$name"
  else
    printf 'FAILED  %s\n' "$name"
    head -c 300 "$work/output" | sed 's/^/          /'
    printf '\n'
    failures=$((failures + 1))
  fi
}

fetch() { curl -sS --max-time 20 "$@"; }

# status <expected> <curl arguments...>
status() {
  local want="$1" got
  shift
  got="$(fetch -o "$work/body" -w '%{http_code}' "$@")"
  [[ "$got" == "$want" ]] || { printf 'HTTP %s instead of %s\n' "$got" "$want"; head -c 200 "$work/body"; return 1; }
}

# contains <text> <curl arguments...>
contains() {
  local text="$1"
  shift
  fetch "$@" >"$work/body"
  grep -qiF -- "$text" "$work/body" || { printf 'missing: %s\n' "$text"; return 1; }
}

cors() {
  contains "access-control-allow-origin: $site" -o /dev/null -D - -X OPTIONS "$api/api/v1/chat" \
    -H "Origin: $site" -H 'Access-Control-Request-Method: POST'
}

# Exposed metrics would tell everyone how busy the business is.
metrics_closed() {
  local got
  got="$(fetch -o /dev/null -w '%{http_code}' "$api/metrics")"
  [[ "$got" == 401 || "$got" == 404 ]] || { printf 'HTTP %s\n' "$got"; return 1; }
}

sign_in() {
  local token
  # Through standard input, so that the password shows up in no process list.
  ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_PASSWORD="$ADMIN_PASSWORD" python3 -c '
import json, os
print(json.dumps({"email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASSWORD"]}))' |
    fetch -c "$work/cookies" -X POST "$api/api/auth/login" -H 'Content-Type: application/json' --data @- >"$work/login"
  token="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1])).get("accessToken", ""))' "$work/login")"
  [[ -n "$token" ]] || { printf 'no session\n'; return 1; }
  printf 'header = "Authorization: Bearer %s"\n' "$token" >"$work/session"
  status 200 --config "$work/session" "$api/api/admin/profile" &&
    status 204 -b "$work/cookies" -X POST "$api/api/auth/logout" -H 'Content-Type: application/json' -d '{}'
}

check 'API is alive' status 200 "$api/livez"
check 'API is ready' status 200 "$api/readyz"
if grep -q '"degraded"' "$work/body" 2>/dev/null; then
  printf 'note    a dependency fails: %s\n' "$(cat "$work/body")"
fi
# With several sites the origin says whose content it is.
check 'API serves the knowledge base' contains '"profile"' -H "Origin: $site" "$api/api/v1/knowledge-base"
check 'API accepts the site as origin' cors
check 'API protects the admin routes' status 401 "$api/api/admin/profile"
check 'API keeps its metrics private' metrics_closed
check 'site is healthy' status 200 "$site/api/health"
check 'site shows the page' contains '<html lang="id"' "$site/"
check 'site shows the English page' contains '<html lang="en"' "$site/en"
check 'site has a content security policy' contains 'content-security-policy:' -o /dev/null -D - "$site/"
check 'site knows the API' contains "$api" -o /dev/null -D - "$site/"
check 'site has a sitemap' contains "<loc>$site/" "$site/sitemap.xml"
check 'site sends visitors of /admin to the login' contains 'location: /login' -o /dev/null -D - "$site/admin"
if [[ -n "${ADMIN_EMAIL:-}" && -n "${ADMIN_PASSWORD:-}" ]]; then
  check 'an admin can sign in' sign_in
fi

if ((failures > 0)); then
  printf '\n%d check(s) failed.\n' "$failures"
  exit 1
fi
printf '\nAll checks passed.\n'
