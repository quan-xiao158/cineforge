#!/usr/bin/env bash
set -euo pipefail

# Ensure macOS /usr/local & Homebrew Node.js (>=22) are in PATH even from GUI MCP hosts
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FLOW_MUSIC_MCP_DIR="${FLOW_MUSIC_MCP_DIR:-$REPO_ROOT/tools/flow-music-mcp}"

export FLOW_MUSIC_MCP_OUTPUT="${FLOW_MUSIC_MCP_OUTPUT:-$REPO_ROOT/flow_outputs/music}"

case "${1:-}" in
  --login|login)
    shift
    exec node "$FLOW_MUSIC_MCP_DIR/dist/login.js" "$@"
    ;;
  --install-antigravity|install-antigravity)
    TARGET_CFG="${2:-$HOME/.gemini/antigravity/mcp_config.json}"
    RUNNER_PATH="$SCRIPT_DIR/run_flow_music_mcp.sh"
    TARGET_CFG="$TARGET_CFG" RUNNER_PATH="$RUNNER_PATH" FLOW_MUSIC_MCP_OUTPUT="$FLOW_MUSIC_MCP_OUTPUT" node - << 'NODE_EOF'
import fs from "node:fs";
import path from "node:path";

const target = process.env.TARGET_CFG;
const runner = process.env.RUNNER_PATH;
const outputDir = process.env.FLOW_MUSIC_MCP_OUTPUT;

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
cfg.mcpServers["flow-music"] = {
  command: runner,
  args: [],
  env: {
    FLOW_MUSIC_MCP_OUTPUT: outputDir,
  },
};
fs.writeFileSync(target, JSON.stringify(cfg, null, 2) + "\n", "utf8");
console.log(`Installed 'flow-music' MCP server into: ${target}`);
console.log(`Registered MCP servers: ${Object.keys(cfg.mcpServers).join(", ")}`);
NODE_EOF
    exit 0
    ;;
  --check)
    DIST_STATE="missing"
    [ -f "$FLOW_MUSIC_MCP_DIR/dist/index.js" ] && DIST_STATE="present"
    printf "REPO_ROOT=%s\nFLOW_MUSIC_MCP_DIR=%s\nNODE=%s (%s)\nDIST=%s\nFLOW_MUSIC_MCP_OUTPUT=%s\n" \
      "$REPO_ROOT" "$FLOW_MUSIC_MCP_DIR" "$(command -v node)" "$(node --version)" "$DIST_STATE" "$FLOW_MUSIC_MCP_OUTPUT"
    exit 0
    ;;
esac

exec node "$FLOW_MUSIC_MCP_DIR/dist/index.js" "$@"
