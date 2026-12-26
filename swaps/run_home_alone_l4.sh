#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

cleanup() {
  echo ""
  echo "[cleanup] 正在检查并释放所有 Colab GPU 会话，防止后台漏费..."
  uv run --no-sync cineforge stop --all || true
}
trap cleanup EXIT INT TERM

echo "=== [1/4] 检查 Colab 登录授权状态 ==="
uv run --no-sync cineforge auth-status

echo "=== [2/4] L4 渲染第 2 段：大堂入场 (18.2s-30.8s | 832x448 | FP8 | 原生20步无Turbo | 保留热机) ==="
caffeinate -i uv run --no-sync cineforge char-swap \
  --job swaps/gugugaga_plaza_shot1_lobby/swap_job.json \
  --gpu L4 --max-side 832 --quant fp8 --no-turbo --keep-alive

echo "=== [3/4] L4 热机零等待接力第 4 段：走廊遇特朗普 + 换声 (33.4s-41.3s | 832x448 | FP8 | 原生20步) ==="
caffeinate -i uv run --no-sync cineforge char-swap \
  --job swaps/gugugaga_plaza_shot2_corridor/swap_job.json \
  --gpu L4 --max-side 832 --quant fp8 --no-turbo --auto-stop

echo "=== [4/4] 尝试自动将 3 段成片推入 Editroom 时间线 (如已开启 Magic MCP) ==="
python3 swaps/editroom_assemble.py || echo "[提示] 成片已全部就绪！打开 Editroom 开启 Settings -> Magic -> Let AI apps edit 后执行 python3 swaps/editroom_assemble.py 即可自动上轨。"
