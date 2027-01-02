#!/usr/bin/env bash
set -euo pipefail

# Ensure macOS /usr/local & Homebrew Node.js (>=22) and npx are in PATH even from GUI MCP hosts
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SUNO_MCP_URL="${SUNO_MCP_URL:-https://api.suno.com/mcp}"

# Store OAuth tokens inside gitignored workspace .agents/.mcp-auth so both Antigravity/CLI and sandboxed Gemini for Mac can share auth
export MCP_REMOTE_CONFIG_DIR="${MCP_REMOTE_CONFIG_DIR:-$SCRIPT_DIR/.mcp-auth}"
mkdir -p "$MCP_REMOTE_CONFIG_DIR"
chmod 700 "$MCP_REMOTE_CONFIG_DIR" 2>/dev/null || true

# Auto-migrate existing ~/.mcp-auth tokens if accessible and workspace cache is still empty
if [ -z "$(ls -A "$MCP_REMOTE_CONFIG_DIR" 2>/dev/null || true)" ] && [ -d "$HOME/.mcp-auth" ] && [ -r "$HOME/.mcp-auth" ]; then
  cp -R "$HOME/.mcp-auth/." "$MCP_REMOTE_CONFIG_DIR/" 2>/dev/null || true
  chmod -R go-rwx "$MCP_REMOTE_CONFIG_DIR" 2>/dev/null || true
fi

load_env_file() {
  local env_file="$1"
  [ -f "$env_file" ] || return 0
  while IFS= read -r raw_line || [ -n "$raw_line" ]; do
    local line="${raw_line#"${raw_line%%[![:space:]]*}"}"
    line="${line%"${line##*[![:space:]]}"}"
    [ -z "$line" ] && continue
    [[ "$line" == \#* ]] && continue
    [[ "$line" == export\ * ]] && line="${line#export }"
    [[ "$line" != *=* ]] && continue
    local key="${line%%=*}"
    local val="${line#*=}"
    key="${key%"${key##*[![:space:]]}"}"
    val="${val#"${val%%[![:space:]]*}"}"
    if [[ ${#val} -ge 2 && "$val" == \"*\" ]]; then
      val="${val#\"}"
      val="${val%\"}"
    elif [[ ${#val} -ge 2 && "$val" == \'*\' ]]; then
      val="${val#\'}"
      val="${val%\'}"
    else
      val="${val%% #*}"
      val="${val%"${val##*[![:space:]]}"}"
    fi
    if [ -n "$key" ] && [ -z "${!key+x}" ]; then
      export "$key=$val"
    fi
  done < "$env_file"
}

if [ -f "$REPO_ROOT/.env" ]; then
  load_env_file "$REPO_ROOT/.env"
elif [ -f "$REPO_ROOT/.git" ]; then
  COMMON_DIR="$(git -C "$REPO_ROOT" rev-parse --git-common-dir 2>/dev/null || true)"
  if [ -n "$COMMON_DIR" ]; then
    MAIN_ROOT="$(cd "$REPO_ROOT" && cd "$COMMON_DIR/.." && pwd)"
    load_env_file "$MAIN_ROOT/.env"
  fi
fi

case "${1:-}" in
  --sync-auth|sync-auth)
    if [ -d "$HOME/.mcp-auth" ] && [ -r "$HOME/.mcp-auth" ]; then
      cp -R "$HOME/.mcp-auth/." "$MCP_REMOTE_CONFIG_DIR/"
      chmod -R go-rwx "$MCP_REMOTE_CONFIG_DIR" 2>/dev/null || true
      echo "Synced Suno MCP auth tokens from $HOME/.mcp-auth -> $MCP_REMOTE_CONFIG_DIR"
    else
      echo "No readable $HOME/.mcp-auth found; run ./.agents/run_suno_mcp.sh once to authorize."
      exit 1
    fi
    exit 0
    ;;
  --install-antigravity|install-antigravity)
    TARGET_CFG="${2:-$HOME/.gemini/antigravity/mcp_config.json}"
    RUNNER_PATH="$SCRIPT_DIR/run_suno_mcp.sh"
    TARGET_CFG="$TARGET_CFG" RUNNER_PATH="$RUNNER_PATH" SUNO_MCP_URL="$SUNO_MCP_URL" node - << 'NODE_EOF'
import fs from "node:fs";
import path from "node:path";

const target = process.env.TARGET_CFG;
const runner = process.env.RUNNER_PATH;
const url = process.env.SUNO_MCP_URL;

fs.mkdirSync(path.dirname(target), { recursive: true });
let cfg = {};
if (fs.existsSync(target)) {
  const raw = fs.readFileSync(target, "utf8").trim();
  if (raw) {
    cfg = JSON.parse(raw);
    const bak = `${target}.bak.${Date.now()}`;
    fs.copyFileSync(target, bak);
    console.log(`Backed up existing config to: ${bak}`);
  }
}
if (!cfg.mcpServers || typeof cfg.mcpServers !== "object") {
  cfg.mcpServers = {};
}
delete cfg.mcpServers["flow-music"];
cfg.mcpServers.suno = {
  command: runner,
  args: [],
  env: {
    SUNO_MCP_URL: url,
  },
};
fs.writeFileSync(target, JSON.stringify(cfg, null, 2) + "\n", "utf8");
console.log(`Installed 'suno' MCP server (and removed stale 'flow-music' if present) into: ${target}`);
console.log(`Registered MCP servers: ${Object.keys(cfg.mcpServers).join(", ")}`);
NODE_EOF
    exit 0
    ;;
  --check)
    HAS_AUTH="no"
    [ -n "$(ls -A "$MCP_REMOTE_CONFIG_DIR" 2>/dev/null || true)" ] && HAS_AUTH="yes"
    printf "REPO_ROOT=%s\nNODE=%s (%s)\nNPX=%s (%s)\nSUNO_MCP_URL=%s\nMCP_REMOTE_CONFIG_DIR=%s (has_tokens=%s)\n" \
      "$REPO_ROOT" "$(command -v node)" "$(node --version)" "$(command -v npx)" "$(npx --version)" "$SUNO_MCP_URL" "$MCP_REMOTE_CONFIG_DIR" "$HAS_AUTH"
    exit 0
    ;;
esac

exec npx -y mcp-remote "$SUNO_MCP_URL" "$@"
