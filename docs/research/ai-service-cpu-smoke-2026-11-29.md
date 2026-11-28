# The D1 roll-out smoke on the compose CPU provider

2026-11-29. D1 (`2812989`) was accepted on the native GPU Ollama; its research note
says CPU latency still needs its own measurement. This is that measurement: the D1
image rolled into the compose stack, three fresh review requests sent straight to the
service.

## What was deployed

- `nexus-ai-service:20261129-01`, source `master` `2812989`.
- Docker Hub's `maven:3.9-eclipse-temurin-21` metadata returns 401 on this host, so
  the image was assembled the way this repository has done it before: host
  `mvn -B -q -f ai-service/pom.xml package -DskipTests`, then a two-line Dockerfile
  on top of `nexus-ai-service:20261128-01` copying the jar to `/app/app.jar`.
  Jar SHA-256 `d07b6bf93159fcad059c00cf8f1abcfd7590e596c0e0ed01c07b128fdaf09920`
  was verified inside the image.
- `app` and `web` had no source change; they were retagged from `20261128-01` to
  `20261129-01` and `.env` moved to `APP_TAG=20261129-01`, so one release tag still
  names the whole stack. Only `ai` was recreated.
- Container environment: `AI_LLM_TIMEOUT=60s`, `AI_LLM_MAX_ATTEMPTS` unset (default
  3), application `AI_SERVICE_READ_TIMEOUT=200s`.
- Rollback target `nexus-ai-service:20261128-01` is still on the host.

## Reproduce

Three payloads with distinct content (the service deduplicates identical content, so a
replay measures the cache, not the model). From inside the service container:

```sh
curl -sS -D /tmp/h8.txt -o /tmp/r8.json -w '%{http_code} %{time_total}' \
  -X POST http://localhost:8000/v1/reviews \
  -H 'Content-Type: application/json' \
  -H "X-AI-Service-Key: $AI_SERVICE_KEY" \
  --data-binary @/tmp/p8.json
```

`p8.json` is a review request with `kind`, `title`, `content`, empty `snippets` and
`budget.maxContextTokens=12000`, `budget.timeoutMs=200000`.

## Result

| payload | status | seconds | `X-Prompt-Version` |
|---|---|---:|---|
| 8 | 504 `model_timeout` | 183.2 | `c2992c58aed9` |
| 9 | 200 | 115.2 | `c2992c58aed9` |
| 10 | 200 | 160.3 | `c2992c58aed9` |

The service log shows the shape: every attempt ends with
`SocketTimeoutException: Read timed out` after 60 s; payload 8 exhausted all three
attempts at 183 s, payload 9 succeeded on attempt 2, payload 10 on attempt 3.

## Reading

- The new prompt is live: all three responses carry `c2992c58aed9`.
- On this CPU provider one generation takes roughly 40–70 s, and the 60 s attempt
  timeout sits inside that distribution. One of three fresh requests returned 504, and
  both successes paid for at least one timed-out attempt.
- The worst case (3 × 60 s + backoff ≈ 183 s) still fits under the application's 200 s
  read timeout, so the application receives the service's 504 rather than timing out
  first.
- This is a capacity result, not a quality regression. C's CPU p95 was already 49.6 s,
  and the D1 prompt is about three times longer (18,067 prompt tokens over 20 cases
  against 6,274).

## What this cannot prove

- Three cases, one run, one host. It is a smoke, not a latency distribution.
- The GPU numbers (p50/p95 2.58 s / 4.47 s) do not transfer to this provider.
- It does not exercise the application path end to end (post → listener → service);
  it calls the same service endpoint with the same budget.
- It says nothing about whether a 90 s attempt would rescue payload 8; that was not run.

## Second attempt: 90 s × 2 (rejected)

Option 1 was tried rather than argued about. `AI_LLM_TIMEOUT` was raised to 90 s,
`AI_LLM_MAX_ATTEMPTS=2` was forwarded through compose, and the application read timeout
was pinned to 200 s. Three more fresh payloads:

| payload | status | seconds | `X-Prompt-Version` |
|---|---|---:|---|
| 11 | 200 | 145.3 | `c2992c58aed9` |
| 12 | 504 `model_timeout` | 181.6 | `c2992c58aed9` |
| 13 | 200 | 172.5 | `c2992c58aed9` |

Ollama's own timings for two completed generations: 52.9 s for 146 tokens (2.74 tok/s)
and 79.3 s for 134 tokens (1.68 tok/s). The slow cases are past 90 s per attempt, so a
longer attempt only moves the retry later.

Rejected because the failure rate is unchanged (one in three) and the successes are
slower: 145 s and 172 s against the 60 s × 3 run's 115 s and 160 s. The arithmetic also
rules out going further:

- 2 × 90 s + backoff ≈ 181 s < 200 s, the most the application waits;
- 3 × 90 s = 271 s > 200 s, so the application would time out first;
- the 240 s review lease rules out stretching the application timeout further.

No retry-preserving timeout split inside 200 s covers this provider's tail. The live
stack stays on 60 s × 3.

## Options, not decided here

1. Keep the CPU provider for demos and accept an occasional 504. A failed review is
   re-dispatched after the lease, so this is delay, not data loss — but it is still a
   user-visible wait.
2. Use a GPU or hosted provider for the local stack. That changes the cost and latency
   assumptions ADR-0026 deliberately kept out of scope, and it is the only option here
   that changes the generation speed itself.
3. Shorten the prompt. D1 is about three times C's length and prompt processing is part
   of the per-attempt cost; this is a prompt-design round with its own quality gate, not
   a timeout change.
