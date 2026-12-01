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

SSH_ARGS=()
SCP_ARGS=()
if [[ -n "$SSH_KEY" ]]; then
  SSH_ARGS+=(-i "$SSH_KEY")
  SCP_ARGS+=(-i "$SSH_KEY")
fi

echo "Uploading HMI Edge source to $SSH_TARGET (Simulator ports/configuration are not touched)..."
scp "${SCP_ARGS[@]}" -r "$TMP_ROOT/$STAGE_NAME" "$SSH_TARGET:~/"

REMOTE_COMMAND="powershell.exe -NoProfile -ExecutionPolicy Bypass -Command \"& (Join-Path \$env:USERPROFILE '$STAGE_NAME\\windows\\Install-HmiEdge.ps1')\""
echo "Running the Windows installer over the existing SSH session..."
ssh "${SSH_ARGS[@]}" "$SSH_TARGET" "$REMOTE_COMMAND"
