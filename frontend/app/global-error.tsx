"use client";

/**
 * Last resort for a failure in the root layout itself. It replaces the whole
 * document, so neither the global stylesheet nor the theme can be relied on.
 */
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="id">
      <head>
        <title>Terjadi kesalahan · tany.ai</title>
      </head>
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#0d101c", color: "#f1f5f9" }}>
        <main style={{ display: "grid", minHeight: "100vh", placeContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
          <h1 style={{ margin: 0, fontSize: 28 }}>Terjadi kesalahan</h1>
          <p style={{ margin: 0 }}>Halaman tidak dapat ditampilkan. Coba lagi sebentar lagi.</p>
          <div>
            <button
              type="button"
              onClick={() => retry()}
              style={{ padding: "12px 20px", border: 0, borderRadius: 8, background: "#6150e2", color: "#fff", fontSize: 16, cursor: "pointer" }}
            >
              Coba lagi
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
