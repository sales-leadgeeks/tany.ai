import type { ReactElement } from "react";
import { prerender } from "react-dom/static.edge";

import { I18nProvider } from "@/lib/i18n/client";
import { DEFAULT_LOCALE } from "@/lib/i18n/config";
import { MESSAGES } from "@/messages";

/**
 * Renders a page the way the server does, including async components, and puts the
 * markup into the document. Nothing is interactive: that is what e2e tests are for.
 */
export async function renderPage(page: Promise<ReactElement>): Promise<string> {
  const { prelude } = await prerender(
    <I18nProvider locale={DEFAULT_LOCALE} messages={MESSAGES[DEFAULT_LOCALE]}>
      {await page}
    </I18nProvider>,
  );
  const html = await new Response(prelude).text();
  document.body.innerHTML = html;
  return html;
}
