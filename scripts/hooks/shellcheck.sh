#!/bin/sh
# ShellCheck for the git hooks. A machine without it can still commit: CI runs it too.
if ! command -v shellcheck >/dev/null 2>&1; then
  echo "shellcheck is not installed, so shell scripts are NOT checked here (CI checks deploy/*.sh)."
  echo "Install it: brew install shellcheck, or apt install shellcheck."
  exit 0
fi
exec shellcheck "$@"
