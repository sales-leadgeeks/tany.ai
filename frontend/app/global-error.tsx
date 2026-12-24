"use client";

import { useSyncExternalStore } from "react";

import { LOCALE_COOKIE } from "@/lib/i18n/config";

const TEXTS = {
  id: { title: "Terjadi kesalahan", description: "Halaman tidak dapat ditampilkan. Coba lagi sebentar lagi.", retry: "Coba lagi" },
  en: { title: "Something went wrong", description: "The page cannot be shown. Try again in a moment.", retry: "Try again" },
};

/** Without the layout there is no provider, so this looks at the address and the cookie. */
function prefersEnglish(): boolean {
  return /^\/en(\/|$)/.test(window.location.pathname) || (window.location.pathname !== "/" && document.cookie.includes(`${LOCALE_COOKIE}=en`));
}

const never = () => () => {};

/**
 * Last resort for a failure in the root layout itself. It replaces the whole
 * document, so neither the global stylesheet, the theme nor the message files can
 * be relied on.
 */
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const locale = useSyncExternalStore(never, prefersEnglish, () => false) ? "en" : "id";
  const text = TEXTS[locale];
  return (
    <html lang={locale}>
      <head>
        <title>{`${text.title} · tany.ai`}</title>
      </head>
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#0d101c", color: "#f1f5f9" }}>
        <main style={{ display: "grid", minHeight: "100vh", placeContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
          <h1 style={{ margin: 0, fontSize: 28 }}>{text.title}</h1>
          <p style={{ margin: 0 }}>{text.description}</p>
          <div>
            <button
              type="button"
              onClick={() => retry()}
              style={{ padding: "12px 20px", border: 0, borderRadius: 8, background: "#6150e2", color: "#fff", fontSize: 16, cursor: "pointer" }}
            >
              {text.retry}
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
