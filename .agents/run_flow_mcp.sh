#!/usr/bin/env bash
set -euo pipefail

# Ensure macOS /usr/local & Homebrew Node.js (>=22), ffmpeg, and whisper-cli are in PATH even from GUI MCP hosts
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FLOW_MCP_DIR="${FLOW_MCP_DIR:-$REPO_ROOT/.tools/flow-mcp}"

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

if [ -z "${GEMINI_API_KEY:-}" ] && [ -n "${GOOGLE_API_KEY:-}" ]; then
  export GEMINI_API_KEY="$GOOGLE_API_KEY"
fi

export FLOW_MCP_OUTPUT="${FLOW_MCP_OUTPUT:-$REPO_ROOT/flow_outputs}"

case "${1:-}" in
  --login|login)
    shift
    exec node "$FLOW_MCP_DIR/dist/login.js" "$@"
    ;;
  --studio|studio)
    shift
    exec node "$FLOW_MCP_DIR/dist/studio.js" "$@"
    ;;
  --install-antigravity|install-antigravity)
    TARGET_CFG="${2:-$HOME/.gemini/antigravity/mcp_config.json}"
    RUNNER_PATH="$SCRIPT_DIR/run_flow_mcp.sh"
    TARGET_CFG="$TARGET_CFG" RUNNER_PATH="$RUNNER_PATH" FLOW_MCP_OUTPUT="$FLOW_MCP_OUTPUT" node - << 'NODE_EOF'
import fs from "node:fs";
import path from "node:path";

const target = process.env.TARGET_CFG;
const runner = process.env.RUNNER_PATH;
const outputDir = process.env.FLOW_MCP_OUTPUT;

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
cfg.mcpServers.flow = {
  command: runner,
  args: [],
  env: {
    FLOW_MCP_OUTPUT: outputDir,
  },
};
fs.writeFileSync(target, JSON.stringify(cfg, null, 2) + "\n", "utf8");
console.log(`Installed 'flow' MCP server into: ${target}`);
console.log(`Registered MCP servers: ${Object.keys(cfg.mcpServers).join(", ")}`);
NODE_EOF
    exit 0
    ;;
  --check)
    printf "REPO_ROOT=%s\nFLOW_MCP_DIR=%s\nNODE=%s (%s)\nFLOW_MCP_OUTPUT=%s\n" \
      "$REPO_ROOT" "$FLOW_MCP_DIR" "$(command -v node)" "$(node --version)" "$FLOW_MCP_OUTPUT"
    exit 0
    ;;
esac

exec node "$FLOW_MCP_DIR/dist/index.js" "$@"
