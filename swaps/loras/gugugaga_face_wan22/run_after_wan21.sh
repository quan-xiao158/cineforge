#!/usr/bin/env bash
set -euo pipefail

WAN21_PID=56861
WAN21_LORA="swaps/loras/gugugaga_face/gugugaga_face.safetensors"
OUT_DIR="swaps/loras/gugugaga_face_wan22"

mkdir -p "$OUT_DIR"

echo "[$(date '+%F %T')] [queue] Waiting for Wan2.1 LoRA training (PID=$WAN21_PID) to finish..."
while kill -0 "$WAN21_PID" 2>/dev/null; do
  sleep 15
done

echo "[$(date '+%F %T')] [queue] PID=$WAN21_PID exited. Settling 5s before starting Wan2.2 LoRA training..."
sleep 5

if [[ -f "$WAN21_LORA" ]]; then
  echo "[$(date '+%F %T')] [queue] Wan2.1 output verified: $WAN21_LORA"
else
  echo "[$(date '+%F %T')] [queue] WARN: $WAN21_LORA not found after PID=$WAN21_PID exited; proceeding to Wan2.2 on Colab."
fi

# Register GPU cleanup trap ONLY after Wan2.1 has exited so cancelling this waiter never stops Wan2.1.
trap 'echo "[$(date "+%F %T")] [queue] Ensuring Colab GPU released..."; uv run cineforge stop --all || true' EXIT INT TERM

echo "[$(date '+%F %T')] [queue] Starting Wan2.2-T2V-A14B dual-expert LoRA training..."
PYTHONUNBUFFERED=1 caffeinate -i uv run cineforge lora-train \
  --model-version wan2.2 \
  --dataset swaps/datasets/gugugaga_face/images \
  --name gugugaga_face_wan22 \
  --trigger gugugaga_face \
  --resolution 768 \
  --steps 1000 \
  --save-every 500 \
  --rank 32 --alpha 16 --lr 1e-4 \
  --gpu G4 --auto-stop \
  2>&1 | tee "$OUT_DIR/train.log"

echo "[$(date '+%F %T')] [queue] Wan2.2-T2V-A14B LoRA training finished successfully."
