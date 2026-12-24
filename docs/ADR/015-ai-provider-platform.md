# ADR-015: Interchangeable AI Providers with a Fallback Chain

- **Status:** Accepted
- **Introduced in:** v2.0.0

## Context

Chat worked with Gemini only. An outage, an exhausted quota or a retired model
left visitors with the answer built from the knowledge base, and changing the
model meant a new deployment. The owner also had no idea what the answers cost.

## Decision

- **One contract.** Gemini, OpenAI, Anthropic and Ollama implement
  `ai.StreamProvider`. A stream ends with exactly one terminal chunk, finish
  reasons and token counts have one meaning, and one test suite runs against all
  of them. A complete answer is a collected stream, so there is no second code
  path per provider.
- **Plain HTTP instead of SDKs.** Each provider needs one request and one event
  format, about 150 lines. Four SDKs would add four ways to handle errors,
  retries and timeouts, and a large dependency tree (Anthropic's module alone
  lists the AWS and Google Cloud SDKs). The formats were checked against the
  official SDK sources and API definitions.
- **A chain, not a retry.** `ai.Chain` asks the selected model first and then the
  other configured providers. It moves on when a provider fails, refuses, answers
  with nothing or stays silent for `AI_FIRST_TEXT_TIMEOUT`. After the first text
  has reached the visitor it never switches.
- **Keys in the environment, choices in the database.** Admins pick provider,
  model and limits in the panel (`app_settings`). Keys are only read from
  environment variables; the API reports whether they are set, never their value.
  Settings are read for every answer, so all API instances agree.
- **Every call is recorded** in `ai_usage` with tokens and an estimated cost, but
  without any text, visitor or conversation.
- **The mock never stands in for a real provider.** Without a key, visitors get
  the answer from the knowledge base ([ADR-008](008-grounded-prompt-with-fallback.md)).

## Consequences

- **Positive:** A provider outage goes unnoticed as long as a second key is set.
  A new model is a change in the panel. Costs are visible per provider and day.
- **Negative:** A question can reach a second company when the first one fails.
  The privacy notice has to name every configured provider; an admin can switch
  fallbacks off. New API features have to be added by hand. Prices are a table
  that has to be maintained (`AI_PRICES` overrides it).

## Alternatives Considered

- **Official SDKs:** see above. Worth revisiting if the assistant starts to use
  tools or files.
- **An OpenAI-compatible endpoint for all providers:** one format, but the
  compatibility layers differ in token counts, finish reasons and refusals, which
  is exactly what has to be uniform here.
- **A gateway such as LiteLLM:** another service to run and secure for a site
  that handles a few questions per minute. `OPENAI_BASE_URL` can point to one.
