import { isApiError } from "./api-client";
import type { MessageKey, MessageValues, Translate } from "./i18n/translator";

// The API answers in English for every client. These are the messages a person
// can run into, with their texts in the interface languages.
const API_MESSAGES: [RegExp, MessageKey][] = [
  [/^(invalid or expired token|authentication required)$/, "errors.sessionEnded"],
  [/^invalid credentials$/, "errors.wrongLogin"],
  [/^too many login attempts$/, "errors.tooManyLogins"],
  [/^too many requests$/, "errors.tooManyRequests"],
  [/^(admin access required|only an admin of the installation may do this)$/, "errors.notAdmin"],
  [/^(domain|email address) already in use$/, "errors.checkInput"],
  [/^the first site cannot be deleted$/, "errors.firstSite"],
  [/^(resource|session|job) not found$/, "errors.gone"],
  [/^another sync or reindex is already running$/, "errors.jobRunning"],
  [/^interrupted by a restart; start it again$/, "errors.interrupted"],
  [/^the server is shutting down/, "errors.interrupted"],
  [/^no content available for embeddings$/, "errors.nothingToEmbed"],
  [/^source disabled$/, "errors.sourceDisabled"],
  [/^invalid (request payload|payload|request body|lead)$/, "errors.checkInput"],
  [/^upload server is unreachable$/, "errors.unreachable"],
  [/^unsupported media type$/, "errors.fileType"],
  [/^content type mismatch$/, "errors.fileMismatch"],
  [/^svg uploads are disabled$/, "errors.noSvg"],
  [/^file is (empty|not a valid image)$/, "errors.notAnImage"],
  [/^image dimensions are too large$/, "errors.imageTooLarge"],
  [/^file exceeds \d+ bytes$/, "errors.fileTooLarge"],
  [/^(internal server error|login failed|session request failed|failed to .+)$/, "errors.server"],
];

const FIELD_MESSAGES: [RegExp, MessageKey, string[]?][] = [
  [/^is required$/, "errors.field.required"],
  [/^must be at least (\S+) characters$/, "errors.field.minCharacters", ["n"]],
  [/^must be at most (\S+) characters$/, "errors.field.maxCharacters", ["n"]],
  [/^must be at least (\S+)$/, "errors.field.min", ["n"]],
  [/^must be at most (\S+)$/, "errors.field.max", ["n"]],
  [/^must be at most (\S+) items$/, "errors.field.maxItems", ["n"]],
  [/^must be between (\S+) and (\S+)$/, "errors.field.between", ["min", "max"]],
  [/^is not configured$/, "errors.field.notConfigured"],
  [/^must not contain duplicates$/, "errors.field.duplicates"],
  [/^(has the wrong type|is invalid)$/, "errors.field.invalid"],
  [/^must be a valid email address$/, "errors.field.email"],
  [/^must be a valid URL$/, "errors.field.url"],
  [/^must be a three-letter currency code$/, "errors.field.currency"],
  [/^must be greater than or equal to price_min$/, "errors.field.priceOrder"],
  [/^is already in use$/, "errors.field.taken"],
  [/^must be host names such as/, "errors.field.domain"],
  [/^is incorrect$/, "errors.field.wrongPassword"],
  [/^must differ from the current password$/, "errors.field.samePassword"],
  [/^is too easy to guess$/, "errors.field.guessable"],
  [/^avatar URL host is not approved$/, "errors.field.imageHost"],
];

export function translateApiMessage(t: Translate, message: string): string {
  const key = API_MESSAGES.find(([pattern]) => pattern.test(message))?.[1];
  return key ? t(key) : message;
}

export function translateFieldMessage(t: Translate, message: string): string {
  for (const [pattern, key, names = []] of FIELD_MESSAGES) {
    const match = message.match(pattern);
    if (match) {
      const values: MessageValues = Object.fromEntries(names.map((name, index) => [name, match[index + 1]]));
      return t(key, values);
    }
  }
  return message;
}

export function translateFieldErrors(t: Translate, errors: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(errors).map(([field, message]) => [field, translateFieldMessage(t, message)]));
}

/** Text to show for a failed API call. */
export function describeError(t: Translate, error: unknown, fallback: MessageKey): string {
  return (isApiError(error) && translateApiMessage(t, error.message)) || t(fallback);
}
