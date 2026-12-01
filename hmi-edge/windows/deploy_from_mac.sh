#!/usr/bin/env bash
set -euo pipefail

REPOSITORY_URL="https://github.com/israrulhaq5/Simulator_EA_INV.git"
SOURCE_BRANCH="feat/windows-hmi-edge-host-20261201"
SSH_TARGET="${HMI_EDGE_SSH_TARGET:-192.168.100.189}"
SSH_KEY="${HMI_EDGE_SSH_KEY:-}"
STAGE_NAME="hmi-edge-deploy-20261201"
TMP_ROOT="$(mktemp -d)"
trap 'rm -rf "$TMP_ROOT"' EXIT

if [[ -n "${HMI_EDGE_SOURCE_DIR:-}" ]]; then
  SOURCE_ROOT="$(cd "$HMI_EDGE_SOURCE_DIR" && pwd)"
else
  if command -v gh >/dev/null 2>&1; then
    gh repo clone israrulhaq5/Simulator_EA_INV "$TMP_ROOT/repository" -- --quiet --depth 1 --single-branch --branch "$SOURCE_BRANCH"
  else
    git clone --quiet --depth 1 --single-branch --branch "$SOURCE_BRANCH" "$REPOSITORY_URL" "$TMP_ROOT/repository"
  fi
  SOURCE_ROOT="$TMP_ROOT/repository/hmi-edge"
fi

test -f "$SOURCE_ROOT/app.py"
test -f "$SOURCE_ROOT/windows/Install-HmiEdge.ps1"
mkdir -p "$TMP_ROOT/$STAGE_NAME"
cp -R "$SOURCE_ROOT/." "$TMP_ROOT/$STAGE_NAME/"

SSH_ARGS=(-o BatchMode=yes -o ConnectTimeout=10)
SCP_ARGS=(-o BatchMode=yes -o ConnectTimeout=10)
if [[ -n "$SSH_KEY" ]]; then
  SSH_ARGS+=(-i "$SSH_KEY")
  SCP_ARGS+=(-i "$SSH_KEY")
fi

echo "Uploading HMI Edge source to $SSH_TARGET (Simulator ports/configuration are not touched)..."
scp "${SCP_ARGS[@]}" -r "$TMP_ROOT/$STAGE_NAME" "$SSH_TARGET:~/"

REMOTE_COMMAND="powershell.exe -NoProfile -ExecutionPolicy Bypass -Command \"& (Join-Path \$env:USERPROFILE '$STAGE_NAME\\windows\\Install-HmiEdge.ps1')\""
echo "Running the Windows installer over the existing SSH session..."
if [ -n "${HMI_EDGE_TOKEN_FILE:-}" ]; then
  if REMOTE_OUTPUT=$(ssh "${SSH_ARGS[@]}" "$SSH_TARGET" "$REMOTE_COMMAND" 2>&1); then
    SSH_STATUS=0
  else
    SSH_STATUS=$?
  fi
  TOKEN=$(printf '%s\n' "$REMOTE_OUTPUT" | tr -d '\r' | sed -n 's/^HMI_PUSH_TOKEN=//p' | tail -n 1)
  REMOTE_OUTPUT=$(printf '%s\n' "$REMOTE_OUTPUT" | sed -E 's/^HMI_PUSH_TOKEN=.*/HMI_PUSH_TOKEN=[redacted]/')
  if [[ ! "$TOKEN" =~ ^[A-Za-z0-9_-]{43,128}$ ]]; then
    TOKEN=""
  fi
  if [ -n "$TOKEN" ]; then
    TOKEN_DIR=$(dirname "$HMI_EDGE_TOKEN_FILE")
    mkdir -p "$TOKEN_DIR"
    chmod 700 "$TOKEN_DIR"
    (umask 077; printf '%s\n' "$TOKEN" > "$HMI_EDGE_TOKEN_FILE")
    chmod 600 "$HMI_EDGE_TOKEN_FILE"
  fi
  printf '%s\n' "$REMOTE_OUTPUT"
  if [ "$SSH_STATUS" -ne 0 ]; then
    exit "$SSH_STATUS"
  fi
  if [ -z "$TOKEN" ]; then
    echo "Windows installer did not return the HMI Push token; inspect service configuration before retrying." >&2
    exit 1
  fi
  echo "HMI_PUSH_TOKEN_FILE=$HMI_EDGE_TOKEN_FILE"
elif [ "${GITHUB_ACTIONS:-}" = "true" ]; then
  echo "Refusing to print the HMI Push token into GitHub Actions logs; set HMI_EDGE_TOKEN_FILE." >&2
  exit 2
else
  ssh "${SSH_ARGS[@]}" "$SSH_TARGET" "$REMOTE_COMMAND"
fi
