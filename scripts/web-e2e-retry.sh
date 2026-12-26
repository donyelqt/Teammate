#!/usr/bin/env bash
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
  if [ "$#" -lt 3 ]; then
    echo "usage: $0 MAX_ATTEMPTS RECLAIM_SNIPPET COMMAND_STRING" >&2
    exit 2
  fi
  retry_until_success "$1" "$2" "$3"
fi
