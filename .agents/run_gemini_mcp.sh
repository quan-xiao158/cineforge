#!/usr/bin/env bash
set -euo pipefail

# Ensure macOS /usr/local & Homebrew Node.js/npx are in PATH even when launched from GUI Antigravity App
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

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

# Load workspace .env (with fallback to main git worktree .env)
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

# Normalize short model aliases to official Gemini API model IDs used by @chrischall/gemini-mcp
case "${GEMINI_IMAGE_MODEL:-}" in
  ""|"nano-banana-3")
    export GEMINI_IMAGE_MODEL="gemini-nano-banana-3"
    ;;
  "nano-banana-2.1")
    export GEMINI_IMAGE_MODEL="gemini-nano-banana-2.1"
    ;;
  "nano-banana-2-lite")
    export GEMINI_IMAGE_MODEL="gemini-3.1-flash-lite-image"
    ;;
esac

export GEMINI_OUTPUT_DIR="${GEMINI_OUTPUT_DIR:-$REPO_ROOT}"
export GEMINI_INPUT_DIR="${GEMINI_INPUT_DIR:-$REPO_ROOT}"
export MCP_CONFIRM_ELICITATION="${MCP_CONFIRM_ELICITATION:-off}"
export MCP_CONFIRM_MODE="${MCP_CONFIRM_MODE:-auto}"

if [ "${GEMINI_MCP_CHECK_ONLY:-0}" = "1" ]; then
  printf "REPO_ROOT=%s\nNODE=%s\nNPX=%s\nGEMINI_IMAGE_MODEL=%s\nGEMINI_OUTPUT_DIR=%s\nHAS_KEY=%s\n" \
    "$REPO_ROOT" "$(command -v node)" "$(command -v npx)" "$GEMINI_IMAGE_MODEL" "$GEMINI_OUTPUT_DIR" \
    "$([ -n "${GEMINI_API_KEY:-}" ] && echo yes || echo no)"
  exit 0
fi

exec npx -y @chrischall/gemini-mcp "$@"
