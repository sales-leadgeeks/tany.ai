# AI providers

Who answers visitors, how to add a provider, and what it costs. The reasons
behind the design are in [ADR-015](ADR/015-ai-provider-platform.md).

## Set up a provider

A provider is available as soon as its variable is set on the API. Keys are read
from the environment only; they are never stored in the database or shown in the
panel.

| Provider | Makes it available | Chat model (default) | Embedding model (default) |
|---|---|---|---|
| Google Gemini | `GOOGLE_GENAI_API_KEY` | `GEMINI_MODEL` (`gemini-3.8-flash`) | `gemini-embedding-2` |
| OpenAI | `OPENAI_API_KEY` | `OPENAI_MODEL` (`gpt-6-luna`) | `text-embedding-3-large` |
| Anthropic | `ANTHROPIC_API_KEY` | `ANTHROPIC_MODEL` (`claude-opus-5-6`) | none |
| Ollama (your own machine) | `OLLAMA_BASE_URL` | `OLLAMA_MODEL` (`gemma4`) | `embeddinggemma` |
| Leapcell | `LEAPCELL_API_KEY`, `LEAPCELL_PROJECT_ID`, `LEAPCELL_TABLE_ID` | fixed | none |

`AI_PROVIDER` selects the first one to ask, and `AI_MODEL` overrides its model.
`mock` needs no key and always gives the same answer; use it for development only.

`GEMINI_BASE_URL`, `OPENAI_BASE_URL` and `ANTHROPIC_BASE_URL` send the requests to
a proxy or gateway instead.

## Settings in the panel

**Pengaturan AI** changes the provider, model, limits and fallbacks without a new
deployment. Saved settings win over `AI_PROVIDER` and `AI_MODEL` and apply to the
next question on every API instance. **Kembalikan ke bawaan** removes them.

- **Test prompt** asks one model with the settings on the page, before saving
  them, and shows the provider's own error message.
- **Maximum tokens** includes the reasoning of the model. Too small a number cuts
  answers off; 8192 is a good start.
- **Temperature** is often not supported any more: Anthropic rejects it, OpenAI
  accepts it only without reasoning, and recent Gemini models ignore it. It is left
  out where it would make a request fail.
- **Reasoning effort** trades speed for depth. Leave it on the default for models
  that do not reason; they reject any other value.

## When a provider fails

The API asks the next available provider, in the order Gemini, OpenAI, Anthropic,
Ollama, Leapcell, or the ones selected in the panel. It moves on when a provider

- answers with an error, refuses, or returns nothing,
- does not start to answer within `AI_FIRST_TEXT_TIMEOUT` (30 seconds), or
- has too small a context window for the request.

It never switches in the middle of an answer. When nobody answers, visitors get
an answer built from the knowledge base. The conversation log and the analytics
name the model that really answered.

Every configured provider can therefore receive visitors' questions. Name them in
your privacy notice, or switch the fallbacks off. See
[`DATA-PRIVACY.md`](DATA-PRIVACY.md).

## Context window

The knowledge base, the earlier turns and the question have to fit into the
model's context window together with the answer. The API estimates the tokens and

1. shortens descriptions, but keeps the name and price of every service,
2. drops the oldest turns,
3. asks the next provider if it still does not fit.

This only matters for small local models. `OLLAMA_CONTEXT_TOKENS` (8192) sets
their window; more needs more memory on that machine.

## Costs

Every call is recorded in `ai_usage` and shown under **Analitik**, whether or not
visitor analytics is enabled. The costs are estimates from the list prices in
`backend/internal/ai/price.go`, checked on 2026-12-24. They ignore discounts, free
quotas and cache-write fees. Calls to a model without a known price are counted
separately. Add or correct prices in USD per million tokens:

```bash
AI_PRICES='{"openai/gpt-6.2-sol":{"input":2,"cachedInput":0.1,"output":10}}'
```

## Check the answers

```bash
make eval
```

asks a fixed set of questions about the sample data and checks the answers for
required facts and invented prices. It uses a fake model and runs in CI. To judge
a real model, name it and set its key; this costs money:

```bash
OPENAI_API_KEY=... make eval EVAL_PROVIDER=openai EVAL_MODEL=gpt-6-luna
```

With a real model it also checks that the answer is in the language of the
question. The fake model cannot translate.
