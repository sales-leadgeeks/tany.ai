# Performance

What was measured before v2.0.0, how to repeat it, and which limits CI enforces.
The numbers come from a virtual machine with 4 CPU cores that also ran the database
and the load generator. They say how the parts compare and where the limits are, not
what your server will do.

## The site

`npm run lighthouse` in `frontend/` builds the site, runs it against the mock API and
fails below the limits. CI runs it on every push. The public pages are measured on a
simulated phone with a slow connection; the median of three runs counts.

| Page | Performance | Accessibility | Best practices | SEO | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|
| Limit | 90 | 95 | 95 | 95 | | | |
| `/` | 98 | 100 | 100 | 100 | 0.9 s | 150 ms | 0 |
| `/en` | 98 | 100 | 100 | 100 | 0.9 s | 170 ms | 0 |
| `/login` | | 100 | 100 | | | | |
| 12 admin pages | | 100 each | | | | | |

### Downloads

Compressed sizes of a first visit. CSS is 15 kB and the font 71 kB everywhere. The public page
has a second font of 11 kB for a single word.

| Page | JavaScript | What it adds |
|---|---|---|
| `/` | 181 kB | React and Next.js are 120 kB of it, the opening scene 5 kB, only on a first visit. A test fails above 185 kB |
| `/login`, `/admin`, lists | 157–169 kB | |
| Pages with forms | 209–212 kB | `react-hook-form` and `zod` |
| Skills, services, projects | 229–235 kB | `dnd-kit` for sorting, only on these pages |
| Analytics | 261 kB | `recharts`, 92 kB, loaded after the numbers are on the screen |
| No page at first | 47 kB | `lottie-web`, loaded when a message was sent or there are no leads yet. A test fails when `/` starts with it |

Images go through `next/image`. Fonts are served from the site itself, reduced to Latin
letters.

## The API

`scripts/load-test.js` is a [k6](https://k6.io) script. Page views ask for the
knowledge base; visitors ask two questions in one conversation and open their history.
Its first lines explain how to start it. Never run it against a paid AI provider.

One API instance with `AI_PROVIDER=mock`, 20 database connections and shared rate
limits, on a database with 1.3 million rows (425,000 chat messages, 100,000 leads,
350,000 events, 51 tenants), 30 seconds each:

| Load per second | Requests/s | Failed | Page data p95 | Whole chat answer p95 | History p95 |
|---|---|---|---|---|---|
| 200 page views, 40 visitors | 320 | 0 | 1.8 ms | 9 ms | 1.6 ms |
| 1,000 page views, 150 visitors | 1,449 | 0 | 5.9 ms | 24 ms | 4.5 ms |
| 2,000 page views, 300 visitors | 2,039 | 4.9 % | 316 ms | 992 ms | 304 ms |

- The API needs 45 to 80 MB of memory and has no goroutines left over afterwards.
- In the last run the machine was full. All failures were `503 chat_busy`: more than
  `CHAT_MAX_CONCURRENT` answers at once. The visitor sees a message and a retry button.
- With a real provider the time of an answer is that of the model, and the provider's
  own limits come long before these. What counts then is `CHAT_MAX_CONCURRENT`: 200
  answers of 5 seconds each are 40 questions per second.
- Next.js keeps the knowledge base for `KNOWLEDGE_CACHE_SECONDS`, so page views hardly
  reach the API at all.

## The database

Checked with `EXPLAIN ANALYZE` on the database above, for the largest tenant with a
third of all rows:

| Query | Uses | Time |
|---|---|---|
| Newest leads, conversations, events | Index in the order of the list | under 1 ms |
| Conversation memory, a visitor's history | Index on the conversation or its owner | 0.1 ms |
| Analytics of 7 days | Index on the time | 6 ms |
| AI costs of 30 days | Index on the time | 23 ms |
| Number of conversations | Reads the tables | 88 ms |
| Search in conversations | Reads the tables | 395 ms |

The search looks for a part of a word, which an ordinary index cannot do. It is slow
only with hundreds of thousands of messages. Setting `CHAT_RETENTION_DAYS` keeps the
table small, and if it ever matters, `pg_trgm` can index it.

`TestNoRouteRunsAQueryPerRow` calls every list and report with little and with more
data and fails when the number of queries changes.

## Coverage

CI fails when a Go package under `internal/` has less than 80 % of its statements
tested, or the frontend less than 70 % of its lines. At v2.0.0 it is 90 % and 81 %.

```bash
make verify                 # everything, as in CI
```
