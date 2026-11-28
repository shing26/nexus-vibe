# AI service on the hosted provider

Status: **frozen 2026-11-29**, base `master` `7e66711`.

## Why this round exists

The D1 roll-out smoke measured the CPU provider at 1.7–2.7 tokens/s. One in three
fresh reviews ends in a 504 `model_timeout`, and the timeout split cannot fix it
inside the 200 s read deadline and 240 s lease (`docs/research/ai-service-cpu-smoke-2026-11-29.md`).

The GPU probe showed the passthrough works — Ollama selected CUDA on the RTX 3050 Ti —
but the GPU has 4 GiB shared with the desktop, leaving ~3.2 GiB, and the probe drove the
Docker engine into the machine's recurring stale-AF_UNIX-socket failure. GPU is rejected.

ADR-0006 already names DeepSeek as the production provider. The existing `sk-` key
authenticates; it returned 402 until the account was topped up and now answers 200.

## Change

- `docker-compose.yml` forwards `AI_LLM_RESPONSE_FORMAT` to the service (default stays
  `json_schema`). Without the passthrough the service cannot be switched to a provider
  that only offers `json_object`, which is DeepSeek's case (ADR-0006).
- `.env.example` documents the hosted block next to the local default:
  endpoint, model, response format.
- The local deployment's `.env` (not committed) points `AI_LLM_ENDPOINT` at
  `https://api.deepseek.com`, `LLM_MODEL=deepseek-chat`, `AI_LLM_RESPONSE_FORMAT=json_object`.
- The local `ollama` and `ollama-warmup` containers are stopped for this deployment;
  they remain the documented fallback.

No prompt, schema, Java or API change.

## Acceptance

1. `docker compose config` renders `AI_LLM_RESPONSE_FORMAT: json_object` on `ai` when
   `.env` sets it, and still renders `json_schema` when it does not.
2. `/healthz` is 200 and one review returns 200 with `X-Prompt-Version:
   c2992c58aed9`, `model` from the hosted provider, and a parseable verdict.
3. The 20-case harness runs against the hosted provider and is recorded as a new,
   separately named baseline. It is not compared to the qwen targets: the model changed,
   so the number is a new reference point, not a pass/fail gate.
4. Three fresh review payloads return 200 and the slowest stays well below the 200 s
   read deadline.
5. The local fallback is unchanged: with `.env` pointing back at `ollama` and
   `json_schema`, the same compose file still renders the previous configuration.

## Verification

```powershell
docker compose -p nexus-vibe --project-directory D:\Nexus-Campus -f "$PWD\docker-compose.yml" config
docker compose -p nexus-vibe --project-directory D:\Nexus-Campus -f "$PWD\docker-compose.yml" up -d --no-build ai
# review probe and 20-case harness against the service
```

The live run and the harness are re-run by an independent verifier.

## Allowed paths

- `docker-compose.yml`
- `.env.example`
- `benchmark/eval/baseline-2026-11-29-deepseek.json`
- `docs/research/ai-service-hosted-2026-11-29.md`
- `docs/INDEX.md`
- `plans/ai-service-hosted-provider.md`

## Forbidden

- Editing prompts, `ReviewSchema`, Java services, the API contract or the frontend.
- Replacing the committed qwen baseline; the hosted baseline is a new file.
- Committing `.env` or any credential.
- Weakening tests or the eval gate.
