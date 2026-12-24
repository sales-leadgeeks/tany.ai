# ADR-018: API Versioning and Deprecation

- **Status:** Accepted
- **Introduced in:** v2.0.0

## Context

The public endpoints have `/v1` in their path, but nothing said what that promises,
what happens on a breaking change, or how a client would hear about it. The admin
and sign-in endpoints have no version at all.

## Decision

**What is versioned.** `/api/v1/*` is public: the site uses it, and so may widgets and
other clients. `/api/admin/*` and `/api/auth/*` belong to the admin panel and change
together with it. They are documented, but carry no promise.

**What may change within a version.** New endpoints, new optional request fields, new
response fields, new values where the documentation says that a list can grow, and new
error messages. Clients must ignore fields they do not know, and rely on `error.code`
instead of `error.message`.

**What needs a new version.** Removing or renaming a field, an endpoint or an error
code; another type or meaning; a new required field; stricter limits on input that
used to be accepted, unless security requires it. The new version is another path,
`/api/v2/...`, and only for the endpoints that change.

**How the end is announced.** A deprecated route keeps working for at least **six
months**. Meanwhile:

- every response carries `Deprecation` (RFC 9745), `Sunset` (RFC 8594) with the
  earliest end, and `Link` headers to the explanation and the successor;
- `docs/openapi.yaml` marks it `deprecated: true`. A test fails when the
  specification and the headers disagree;
- `CHANGELOG.md` lists it under "Deprecated";
- `tanyai_http_requests_total` shows by route who still uses it.

After the sunset date, the route answers `410 Gone` for one more release.

`GET /healthz` is the first case: `/livez` and `/readyz` replace it.

## Consequences

- **Positive:** Clients learn of a change from the response itself, and the owner sees
  in the metrics when a route can go.
- **Negative:** Two versions of an endpoint may have to be kept for half a year.

## Alternatives Considered

- **A version in a header or media type:** invisible in logs, awkward in a browser, and
  easy for a CDN to get wrong.
- **Dates as versions:** suits an API with many consumers and frequent changes. This one
  has five public resources.
