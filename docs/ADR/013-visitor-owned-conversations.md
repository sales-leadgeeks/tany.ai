# ADR-013: Visitor-Owned Conversations

- **Status:** Accepted
- **Introduced in:** v2.0.0

## Context

Visitors chat without an account. Conversations used to have no owner: anyone who
knew or guessed an ID could read, rename or delete one, and the list endpoint
returned nothing useful because it had nobody to list for. Visitors do expect to
find an earlier conversation again.

## Decision

- The browser creates 256 random bits on the first question, keeps them in
  `localStorage`, and sends them as `X-Visitor-Token`.
- The API stores only the SHA-256 hash (`chat_sessions.owner_hash`). Every visitor
  endpoint filters by it, and answers 404 for a conversation of somebody else.
- Asking a question with an inaccessible `chatId` starts a new conversation
  instead of failing.
- Requests without a valid token still get answers, but their conversations cannot
  be listed or resumed.

## Consequences

- An ID that leaks through a log or a screenshot is worthless without the token.
- Clearing browser data loses access to earlier conversations. If a retention
  period is set, they are deleted later; otherwise the admin has to do it.
- A script running on the site could read the token. The strict Content Security
  Policy is the defence; the token gives access to one visitor's chats only.
- A hash without a salt is enough, because the token has too much entropy to guess.

## Alternatives Considered

- **An HttpOnly cookie:** the API is usually on another site than the frontend, so
  it would be a third-party cookie, which browsers block.
- **Visitor accounts:** far too much friction for a pre-sales chat.
- **IP address or fingerprint:** unreliable, shared, and personal data.
