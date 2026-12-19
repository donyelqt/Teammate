#!/usr/bin/env bash
# Canary: prove the shared retry helper recovers from a real HTTP 429.
#
# Starts a throwaway registry that returns 429 for the first N /manifest
# requests then 200, drives the shared scripts/web-e2e-retry.sh helper
# against it, and asserts the helper retries and succeeds. Exits non-zero if
# the retry logic regresses (e.g. backoff removed), which is the failure mode
# that previously slipped through and made web-e2e fail intermittently.
#
# Runs on the developer machine and in CI. No external services. The shim is
# written to a fixed path next to this script (not /tmp, which is not a
# shared filesystem path on Windows) and removed on exit.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HELPER="$SCRIPT_DIR/web-e2e-retry.sh"
PORT="${PORT:-6301}"
RESET_LIMIT="${RESET_LIMIT:-3}"
SHIM_SCRIPT="${SCRIPT_DIR}/.canary-shim.py"
SHIM_LOG="${SCRIPT_DIR}/.canary_shim.log"

shim_pid=""
cleanup() {
  [ -n "${shim_pid}" ] && kill "${shim_pid}" 2>/dev/null || true
  rm -f "${SHIM_SCRIPT}" "${SHIM_LOG}" 2>/dev/null || true
  return 0
}
trap cleanup EXIT

# Write the shim: 429 for the first RESET_LIMIT /manifest requests, then 200;
# /healthz returns 200 without consuming the budget so readiness probing does
# not eat the 429s the assertion relies on.
cat > "${SHIM_SCRIPT}" <<'PY'
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

port = int(sys.argv[1])
limit = int(sys.argv[2])
n = {"v": 0}


class H(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/healthz":
            body = b"ok"
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        n["v"] += 1
        if n["v"] <= limit:
            self.send_response(429)
            self.send_header("Retry-After", "1")
            self.end_headers()
            self.wfile.write(b"429 Too Many Requests (rate limit)")
        else:
            body = b'{"ok":true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    def log_message(self, *a):
        pass


ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
PY

python3 "${SHIM_SCRIPT}" "$PORT" "$RESET_LIMIT" > "${SHIM_LOG}" 2>&1 &
shim_pid=$!

# Wait for the shim. It binds in well under a second; give it a generous but
# bounded budget, and do not let `set -e` abort on a failed probe.
ready=0
i=0
while [ "${i}" -lt 200 ]; do
  if curl -sf -m 2 -o /dev/null "http://127.0.0.1:${PORT}/healthz" 2>/dev/null; then ready=1; break; fi
  i=$((i + 1))
  sleep 0.1
done
if [ "${ready}" != 1 ]; then
  echo "::error::canary: shim did not start on port ${PORT} (pid ${shim_pid})"
  echo "  shim log: $(head -3 "${SHIM_LOG}" 2>/dev/null)"
  exit 1
fi

# The helper runs its command in a child shell, so pass a self-contained
# command string (not a shell function) that surfaces the real 429 and
# succeeds on 200.
CMD='code=$(curl -s -m 5 -o /dev/null -w "%{http_code}" http://127.0.0.1:'"${PORT}"'/manifest); echo "  flaky: shim HTTP $code"; if [ "$code" = "429" ]; then echo "  error from registry: Rate exceeded" >&2; exit 1; fi; [ "$code" = "200" ] || exit 1'

echo "canary: driving shared retry helper against real 429s (budget=${RESET_LIMIT})"
if bash "${HELPER}" 6 'true' "$CMD"; then
  echo "canary PASSED: retry recovered from real 429s"
  exit 0
else
  echo "::error::canary FAILED: retry did not recover from 429s"
  exit 1
fi
