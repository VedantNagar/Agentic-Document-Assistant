#!/bin/sh
# Run from the project root (on your machine, not inside a container)
# after "docker compose up -d". Downloads the LLM into the ollama_data volume,
# so it only needs to run once.

set -e

MODEL="${OLLAMA_MODEL:-qwen2.5:1.5b}"

echo "Pulling $MODEL into the ollama container..."
docker compose exec ollama ollama pull "$MODEL"
docker compose exec ollama ollama list
