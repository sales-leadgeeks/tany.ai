import type { ReactElement, ReactNode } from "react";
import { render as renderBare, type RenderOptions, screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

import { ToastProvider } from "@/components/admin/ToastProvider";

import { createI18n } from "@/lib/i18n";
import { I18nProvider } from "@/lib/i18n/client";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config";
import { MESSAGES } from "@/messages";

export * from "@testing-library/react";

/** Texts and formats without a component, for functions that take them. */
export function i18nFor(locale: Locale = DEFAULT_LOCALE) {
  return createI18n(locale, MESSAGES[locale]);
}

/** Renders with the texts of a language, Indonesian unless told otherwise. */
export function render(ui: ReactElement, { locale = DEFAULT_LOCALE, ...options }: RenderOptions & { locale?: Locale } = {}) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <I18nProvider locale={locale} messages={MESSAGES[locale]}>
      {children}
    </I18nProvider>
  );
  return renderBare(ui, { wrapper, ...options });
}

/** For lists of the admin panel, which report in toasts. */
export function renderWithToasts(ui: ReactElement, options?: Parameters<typeof render>[1]) {
  return render(<ToastProvider>{ui}</ToastProvider>, options);
}

/** Answers the question in the open dialog: the last button does it, the first one does not. */
export async function answer(user: UserEvent, yes: boolean) {
  const buttons = within(await screen.findByRole("dialog")).getAllByRole("button");
  await user.click(buttons.at(yes ? -1 : 0)!);
}
