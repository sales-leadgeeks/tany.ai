# Data privacy

What personal data tany.ai stores, why, for how long, and how to delete it. The
column-level view is in [`DATA-MODEL.md`](DATA-MODEL.md).

This document describes the software. The operator of an instance decides the
legal basis, publishes a privacy notice and signs agreements with the hosting
and AI providers.

With several sites in one installation (`MULTI_TENANT=true`), all of this is kept apart
per site. Each owner sees only their own visitors; the operator of the installation
can read the database and is a processor for all of them. The retention periods are the
same for every site.

## Visitor data

| Data | Where | Why | Kept for |
|---|---|---|---|
| Questions and answers | `chat_history` | Conversation memory; the owner reviews what visitors ask | Until deleted, or `CHAT_RETENTION_DAYS` after the last message |
| Conversation title (start of the first question) | `chat_sessions` | Lets the visitor find a conversation again | Same as above; deleted together |
| Name, email, message | `leads` | The visitor asked to be contacted | Until deleted, or `LEAD_RETENTION_DAYS` |
| User agent, response time, success, session ID | `analytics_events` | Usage statistics | Forever, or `ANALYTICS_RETENTION_DAYS`. Recorded only when `ENABLE_ANALYTICS=true` |
| Tokens, duration and estimated cost of each AI call | `ai_usage` | The owner sees what answers cost. Holds no text and no link to a visitor or conversation | Forever, or `ANALYTICS_RETENTION_DAYS` |
| Random visitor token | The visitor's browser (`localStorage`); its SHA-256 hash in `chat_sessions.owner_hash` | Show a visitor only their own conversations | Browser: until the visitor clears site data. Hash: deleted with the conversation |
| ID of the last conversation | The visitor's browser (`localStorage`) | Resume it | Until the visitor starts a new chat or clears site data |

**Nothing of this expires by itself.** The three periods are `0` by default, which keeps
the data forever. Laws such as Indonesia's UU PDP and the GDPR expect personal data to
be kept no longer than its purpose needs, so an operator should choose periods and name
them in the privacy notice. 90 days for conversations and 365 for leads are a reasonable
start. The first deletion happens when the API starts with the new setting.

**Not stored:** IP addresses. Rate limiting counts requests per address for a few
minutes under a keyed hash, in memory or in the `rate_limits` table. Request logs
contain only the network part (`/24` or `/48`).

**Not redacted:** Chat text is stored as typed. If a visitor types an email
address or phone number into the chat, it stays in `chat_history` until the
retention period ends or the conversation is deleted.

**The visitor token** is random and is not derived from anything about the
visitor or the device. It is a strictly functional value, not a tracking ID:
analytics does not receive it.

## Data sent to third parties

| Recipient | What is sent | When |
|---|---|---|
| The selected chat provider | The question, recent turns of the conversation and the public knowledge base | Every chat message |
| Other configured chat providers | The same | Only when the selected one fails. An admin can switch each of them off under **Pengaturan AI** |
| The selected embedding provider | The question; knowledge-base text during a re-index | Only when `ENABLE_PERSONALIZATION=true` |
| Object storage (Supabase or S3) | Images the admin uploads | On upload |

Visitor names, emails and IP addresses are not added to prompts. OpenAI and Gemini
are asked not to store the requests (`store: false`); their own abuse monitoring
and the terms of the account still apply. With Ollama nothing leaves the machines
of the operator.

## Owner and admin data

| Data | Where | Notes |
|---|---|---|
| Name, contact details, bio | `profile` | Public by design: shown on the site and used in answers |
| Email, bcrypt password hash | `users` | Deleted only by an operator |
| SHA-256 hash of refresh tokens | `refresh_tokens` | Deleted daily after they expire |
| SHA-256 hash of the address used in a sign-in attempt | `login_throttle` | Deleted after a successful sign-in, or within two days |

## How deletion works

Deleting a site under **Situs** deletes its content, visitors, statistics and accounts at
once. Uploaded images stay in the object storage, and backups keep the data until they
expire.

The API deletes what is older than the configured periods when it starts and every 24
hours after that (`backend/internal/retention`). Expired sign-in tokens, old job results
and rate-limit counters go at the same time, whatever the periods are. Each run logs `retention_completed` with the
number of rows per category.

A conversation counts from its **last** message, so an ongoing conversation is
never cut in half.

### Delete one visitor's data on request

A visitor can delete a conversation from the chat history list. The admin can
search and delete chats and leads in the panel (**Percakapan** and **Lead**), or
in SQL:

```sql
-- One conversation; its messages are deleted with it.
DELETE FROM chat_sessions WHERE id = '<conversation id>';

-- Conversations that mention an address, for review before deleting.
SELECT chat_id, created_at, user_input FROM chat_history
WHERE user_input ILIKE '%visitor@example.com%';

-- Leads.
DELETE FROM leads WHERE LOWER(email) = LOWER('visitor@example.com');
```

Backups keep deleted rows until the backup itself expires. See
[`scripts/README.md`](../scripts/README.md) for backup retention.
