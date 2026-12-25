import { render, screen, within } from "@/tests/helpers/render";
import { describe, expect, it } from "vitest";

import { createMarker } from "@/lib/marks";

import { Markdown, settleMarkdown } from "./Markdown";

function html(text: string): string {
  return render(<Markdown text={text} />).container.innerHTML;
}

describe("Markdown", () => {
  it("renders bold, italic and code", () => {
    render(<Markdown text={"**Layanan** *kami* dan `npm test`"} />);
    expect(screen.getByText("Layanan").tagName).toBe("STRONG");
    expect(screen.getByText("kami").tagName).toBe("EM");
    expect(screen.getByText("npm test").tagName).toBe("CODE");
  });

  it("renders lists, including nested and ordered ones", () => {
    render(<Markdown text={"Layanan:\n\n1. **Website**\n   - Desain\n   - Kode\n2. Chatbot\n\nTerima kasih"} />);
    const [ordered, nested] = screen.getAllByRole("list");
    expect(ordered.tagName).toBe("OL");
    expect(nested.tagName).toBe("UL");
    expect(within(nested).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("Terima kasih").tagName).toBe("P");
  });

  it("keeps items separated by blank lines in one list", () => {
    render(<Markdown text={"- satu\n\n- dua"} />);
    expect(screen.getAllByRole("list")).toHaveLength(1);
  });

  it("opens links safely", () => {
    render(<Markdown text={"[Situs](https://example.com/a) dan https://example.com/b. Email [saya](mailto:a@example.com)"} />);
    const link = screen.getByRole("link", { name: "Situs" });
    expect(link).toHaveAttribute("href", "https://example.com/a");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    // The full stop ends the sentence, not the URL.
    expect(screen.getByRole("link", { name: "https://example.com/b" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "saya" })).toHaveAttribute("href", "mailto:a@example.com");
  });

  it.each([
    "[klik](javascript:alert(1))",
    "[klik](JaVaScRiPt:alert`1`)",
    "[klik](data:text/html;base64,PHNjcmlwdD4=)",
    "[klik](//evil.example)",
  ])("does not link %s", (text) => {
    expect(html(text)).not.toContain("<a");
  });

  it("shows HTML as text", () => {
    const output = html('<img src=x onerror="alert(1)"> <script>alert(1)</script> **<b>x</b>**');
    expect(output).not.toMatch(/<(img|script|b)[ >]/);
    expect(output).toContain("&lt;script&gt;");
  });

  it("leaves unfinished and ordinary punctuation alone while streaming", () => {
    expect(render(<Markdown text={"**Laya"} />).container).toHaveTextContent("**Laya");
    expect(render(<Markdown text={"snake_case_name dan 2 * 3 * 4"} />).container).toHaveTextContent("snake_case_name dan 2 * 3 * 4");
    expect(html("```js\nconst a = 1;")).toContain("<pre");
  });

  it("treats headings as bold text so the page outline stays intact", () => {
    render(<Markdown text={"## Harga"} />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("Harga")).toBeInTheDocument();
  });

  it("stays fast on hostile input", () => {
    const started = performance.now();
    html("**".repeat(4000) + "[".repeat(4000) + "_a".repeat(4000));
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe("names of lines", () => {
  const mark = createMarker([{ kind: "service", id: "1", name: "Landing Page" }]);

  it("lead to the line, also inside bold text and lists", () => {
    render(<Markdown text={"- **Landing Page**: 2 minggu"} mark={mark} />);
    const link = screen.getByRole("link", { name: "Landing Page" });
    expect(link).toHaveAttribute("href", "#service-1");
    expect(link).toHaveAttribute("data-kind", "service");
    expect(link.closest("strong")).not.toBeNull();
  });

  it("stay plain in code and in links, which lead somewhere else", () => {
    render(<Markdown text={"`Landing Page` dan [Landing Page](https://example.com)"} mark={mark} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveAttribute("href", "https://example.com");
  });
});

describe("settleMarkdown", () => {
  it.each([
    ["Mulai **IDR 5", "Mulai **IDR 5**"],
    ["Mulai **", "Mulai "],
    ["Mulai **IDR 5*", "Mulai **IDR 5**"],
    ["Mulai *", "Mulai "],
    ["Mulai **IDR 5** saja", "Mulai **IDR 5** saja"],
  ])("closes what has not arrived yet: %s", (partial, settled) => {
    expect(settleMarkdown(partial)).toBe(settled);
  });
});
