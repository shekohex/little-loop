#!/bin/sh
# Reads PROCESSOR_TOKEN from the file PROCESSOR_TOKEN_FILE names, if it is set.
set -eu
if [ -n "${PROCESSOR_TOKEN_FILE:-}" ]; then
  PROCESSOR_TOKEN=$(cat "$PROCESSOR_TOKEN_FILE")
  export PROCESSOR_TOKEN
fi
exec "$@"
