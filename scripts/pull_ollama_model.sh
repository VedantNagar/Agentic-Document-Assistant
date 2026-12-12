#!/bin/sh
# Wait until Ollama is ready, then pull the model if not already present.
# Run this once after "docker compose up": docker compose exec ollama sh /pull_model.sh

set -e

MODEL="${OLLAMA_MODEL:-qwen2.5:1.5b}"

echo "Waiting for Ollama to be ready..."
until curl -sf http://localhost:11434/api/tags > /dev/null 2>&1; do
  sleep 2
done

echo "Ollama is ready. Checking for model: $MODEL"

if ollama list | grep -q "$MODEL"; then
  echo "Model $MODEL already present."
else
  echo "Pulling model $MODEL ..."
  ollama pull "$MODEL"
  echo "Done."
fi
