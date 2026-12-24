# ADR-017: Two Languages with Typed Message Files

- **Status:** Accepted
- **Introduced in:** v2.0.0

## Context

Every text was written in Indonesian inside the components, so clients from
abroad got an interface and an assistant they could not read. Three questions had to
be answered: where the language comes from, where the texts live, and what
happens to the text the owner writes.

## Decision

- **The address decides on the public site.** Indonesian is at `/`, English at
  `/en`. `proxy.ts` rewrites `/en` to the same page and passes the language on in
  the `x-locale` request header, which clients cannot set themselves. `hreflang`,
  the canonical address, the sitemap and the share image follow.
- **A cookie decides everywhere else.** The login page and the admin panel are not
  indexed and have no second address. `ta_locale` is set only when someone uses
  the switch.
- **No redirect based on `Accept-Language`.** A link opens the same page for
  everyone, and search engines see both versions.
- **Messages are JSON files per area** in `frontend/messages/{id,en}`. Message keys
  are typed from the Indonesian file. A page passes only the groups it needs to
  client components.
- **About 200 lines of our own instead of a library.** `frontend/lib/i18n` replaces
  placeholders, picks plural forms with `Intl.PluralRules`, and formats dates,
  numbers and prices with `Intl`. This is the pattern in the Next.js guide.
- **The owner's text is not translated.** Names, descriptions and duration labels
  appear as written.
- **The assistant follows the question.** The page's language, `locale` in the chat
  request, selects the language of the instructions and of the answers that are
  written without an AI provider. The instructions tell the model to answer in the
  language of the last question.
- **The API keeps its error messages in English.** The frontend translates them.

## Consequences

- **Positive:** A typo in a key does not compile. Tests fail when a message is
  missing in one language, is not used, has other placeholders, or when text is
  written into a component.
- **Negative:** The English page can show Indonesian descriptions.
- **Negative:** Every page renders per request. That was already the case because
  of the CSP nonce.

## Alternatives Considered

- **next-intl:** the most common choice. It brings routing, ICU messages and its
  own middleware, of which this project needs very little.
- **`/id` and `/en` for everything:** changes the address of the existing site and
  adds a language to admin links that nobody shares.
- **Translating the owner's text automatically:** prices and promises would be
  published in words the owner never read.

## Migration path

- **A third language:** add it to `LOCALES`, copy the message files, and add its texts
  to `backend/internal/services/prompt/language.go`.
- **Translated content:** a table of translations per content row, edited in the
  panel, with the original as the fallback.
