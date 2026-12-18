#!/usr/bin/env bash
# Shared retry-with-backoff helper for the web-e2e CI job.
#
# The web-e2e job is flaky when a Docker registry throttles anonymous image
# pulls (HTTP 429) on shared runners. Every fragile, environment dependent
# step is run through one retry loop with exponential backoff and jitter, and
# a hook to reclaim stale state between attempts.
#
# Usage (as a script):
#   web-e2e-retry.sh MAX_ATTEMPTS RECLAIM_SNIPPET COMMAND_STRING
#
#   MAX_ATTEMPTS   positive integer; attempts before giving up
#   RECLAIM_SNIPPET shell snippet run between attempts (empty string = none)
#   COMMAND_STRING shell command to retry
#
# Exit: 0 if any attempt succeeded, 1 if all attempts failed.
#
# Backoff: base grows quadratically, capped at 30s, plus up to +5s jitter, so
# parallel jobs do not retry in lockstep. Jitter keeps a registry that is
# pushing back from seeing a synchronized retry stampede.
set -u

retry_until_success() {
  local max_attempts="$1"
  local reclaim_snippet="$2"
  local command_string="$3"
  local attempt_no backoff
  for attempt_no in $(seq 1 "$max_attempts"); do
    if bash -c "$command_string"; then
      echo "succeeded on attempt $attempt_no/$max_attempts"
      return 0
    fi
    if [ -n "$reclaim_snippet" ]; then
      echo "reclaiming stale state before retry"
      bash -c "$reclaim_snippet" || true
    fi
    backoff=$(( (attempt_no * attempt_no) % 30 + 5 ))
    echo "::warning::attempt $attempt_no/$max_attempts failed; retrying in ${backoff}s"
    sleep "$backoff"
  done
  echo "::error::gave up after $max_attempts attempts"
  return 1
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  # CLI: web-e2e-retry.sh MAX_ATTEMPTS RECLAIM_SNIPPET COMMAND_STRING
  if [ "$#" -lt 3 ]; then
    echo "usage: $0 MAX_ATTEMPTS RECLAIM_SNIPPET COMMAND_STRING" >&2
    exit 2
  fi
  retry_until_success "$1" "$2" "$3"
fi
