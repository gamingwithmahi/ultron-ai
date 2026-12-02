# ULTRON local AI mode

ULTRON's default runtime remains cloud mode. Local mode is opt-in and does not silently fall back to Gemini or OpenAI.

## Local development only
1. Install Ollama on the same machine that runs the ULTRON Node server.
2. Pull a model you have reviewed and have enough memory to run, for example `ollama pull qwen2.5:3b`.
3. Set `AI_MODE=offline`, `ULTRON_OLLAMA_URL=http://127.0.0.1:11434`, and `ULTRON_LOCAL_MODEL=qwen2.5:3b`.
4. Restart ULTRON. If Ollama is unavailable, local chat fails closed; cloud credentials are not used.

The endpoint validator accepts loopback hosts only. A Render-hosted ULTRON process cannot reach Ollama running on a personal Android phone through 127.0.0.1; this feature is intended for a local ULTRON server on the same device/host. Do not expose Ollama publicly or forward its port to the Internet.

Cloud mode remains the default and continues to use `AI_PROVIDER=gemini|openai`. No production environment variables are changed by this code.
