# The AI service on DeepSeek: the switch that removes the CPU tail

2026-11-29. The CPU smoke (`ai-service-cpu-smoke-2026-11-29.md`) showed one in three
fresh reviews ending in a 504, and the GPU probe was rejected: the RTX 3050 Ti has 4 GiB
shared with the desktop, and the probe drove the Docker engine into the machine's
recurring stale-AF_UNIX-socket failure. ADR-0006 already names DeepSeek as the
production provider, so the local stack was switched to it.

## What changed

- `docker-compose.yml` now forwards `AI_LLM_RESPONSE_FORMAT` (default `json_schema`).
  DeepSeek only offers schema-less JSON, so the service runs with `json_object` and the
  existing repair-parse path, exactly as ADR-0006 describes.
- The local `.env` (not committed) points at `https://api.deepseek.com`,
  `LLM_MODEL=deepseek-chat`, `AI_LLM_RESPONSE_FORMAT=json_object`. The provider key was
  already present.
- `nexus-ollama` and `nexus-ollama-warmup` are stopped for this deployment; they remain
  the documented local fallback. No prompt, schema or Java change.

## Verify the switch

```powershell
docker compose -p nexus-vibe --project-directory D:\Nexus-Campus -f "$PWD\docker-compose.yml" config
docker compose -p nexus-vibe --project-directory D:\Nexus-Campus -f "$PWD\docker-compose.yml" up -d --no-build ai
```

`config` renders `AI_LLM_ENDPOINT=https://api.deepseek.com`,
`AI_LLM_RESPONSE_FORMAT=json_object`, `LLM_MODEL=deepseek-chat`. `nexus-ai` reports
healthy, and `/healthz` answers 200.

## Live smoke

Three fresh payloads (distinct content, no cache replay) sent from inside `nexus-ai` to
`/v1/reviews`:

| payload | status | seconds | prompt | model |
|---|---|---:|---|---|
| 15 | 200 | 5.43 | `c2992c58aed9` | `deepseek-chat` |
| 16 | 200 | 1.90 | `c2992c58aed9` | `deepseek-chat` |
| 17 | 200 | 1.94 | `c2992c58aed9` | `deepseek-chat` |

The first probe before the batch returned 200 in 6.47 s with a correct `critical`
verdict for a SQL-concatenation snippet.

## 20-case harness

`benchmark/eval/baseline-2026-11-29-deepseek.json`, same 20 cases, same prompt, service
behind `http://ai:8000`:

| metric | value |
|---|---|
| score agreement | 0.90 |
| severity agreement | 0.95 |
| validWithEvidence | 17/20 |
| invalid rate | 0.00 |
| repair rate | 0.00 |
| p50 / p95 | 1.60 s / 2.07 s |
| prompt / completion tokens | 17,864 / 3,818 |

Two cases miss, both by being one band too lenient:

- `loose-equality`: 8 / low against a 2–6 band and medium|high;
- `ignored-error`: 6 / medium against a 2–5 band (severity is accepted).

This is a new reference point, not a pass/fail gate: the model changed, so the qwen
targets from D1 do not apply.

## What this does not prove

- One run on one day. `deepseek-chat` is an alias: a direct probe against the provider
  answered with `"model":"deepseek-flash"`, while the service reports the configured
  name. The served variant can change without a deploy.
- Cost is not computed here; the run used 21,682 tokens.
- The comparison with qwen is a 20-case corpus fit, not a distribution estimate, and
  the two models were not run on a held-out set.
- It says nothing about availability: a provider outage now fails reviews where the
  local model would have degraded instead.

## Rollback

Point `.env` back at `http://ollama:11434/v1` with `LLM_MODEL=qwen2.5:3b` and
`AI_LLM_RESPONSE_FORMAT=json_schema`, start `ollama` and `ollama-warmup`, and recreate
`ai`. The local image `nexus-ai-service:20261129-01` is unchanged by this switch.
