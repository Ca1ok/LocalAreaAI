#!/usr/bin/env bash
# Run on the strongest machine (your Mac). Usage: ./start-host.sh "GROUP" "PASSWORD" PC_IP[,PC2_IP...]
# Needs: llama.cpp built WITH RPC (brew install llama.cpp, or a release/build with -DGGML_RPC=ON), python3.
set -e
GROUP="$1"; PASS="$2"; WORKERS="${3:-}"
MODEL="${MODEL:-unsloth/Qwen3-30B-A3B-GGUF:Q4_K_M}"   # change to e.g. unsloth/Qwen3-32B-GGUF:Q4_K_M
RPC=""; for ip in ${WORKERS//,/ }; do RPC="$RPC${RPC:+,}$ip:50052"; done
llama-server -hf "$MODEL" ${RPC:+--rpc "$RPC"} -ngl 99 -c 8192 --host 127.0.0.1 --port 8081 --jinja &
LP=$!; trap 'kill $LP' EXIT
python3 "$(dirname "$0")/bridge.py" --group "$GROUP" --password "$PASS" --workers "$WORKERS"
