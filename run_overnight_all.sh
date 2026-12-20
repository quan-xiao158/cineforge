#!/usr/bin/env bash
set -uo pipefail

cd /Users/quanxingxiao/workspace/cineforge

cleanup() {
  echo "[overnight] Ensuring all Colab GPU sessions are stopped..."
  uv run cineforge stop --all || true
}
trap cleanup EXIT INT TERM

echo "============================================================"
echo "[overnight] $(date '+%Y-%m-%d %H:%M:%S') Step 1/2: Main Film (gugugaga_beef_noodles, --skip-existing)"
echo "============================================================"
uv run cineforge render stories/gugugaga_beef_noodles/storyboard.json \
  --gpu G4 \
  --skip-existing \
  --keep-alive
rc1=$?

if [ $rc1 -ne 0 ]; then
  echo "[overnight] Main film exited with code $rc1. Stopping GPU via EXIT trap."
  exit $rc1
fi

echo "============================================================"
echo "[overnight] $(date '+%Y-%m-%d %H:%M:%S') Step 2/2: Universal Outro (gugugaga_outro, --skip-existing)"
echo "============================================================"
uv run cineforge render stories/gugugaga_outro/storyboard.json \
  --gpu G4 \
  --skip-existing \
  --auto-stop
rc2=$?

echo "============================================================"
echo "[overnight] $(date '+%Y-%m-%d %H:%M:%S') Batch finished (main=$rc1, outro=$rc2)"
echo "============================================================"
exit $rc2
