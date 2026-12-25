export type LineKind = "service" | "project" | "skill";

/** A line of the page that an answer can name. */
export type Line = { kind: LineKind; id: string; name: string };

export type TextPart = { text: string; line?: Line };

/** The id of a line in the page, which is also the target of links to it. */
export const lineAnchor = ({ kind, id }: Pick<Line, "kind" | "id">) => `${kind}-${id}`;

type Named = {
  services: { id: string; name: string }[];
  projects: { id: string; title: string }[];
  skills: { name: string }[];
};

/** Everything on the page that has a name. Skills have no id of their own. */
export function linesOf({ services, projects, skills }: Named): Line[] {
  return [
    ...services.map(({ id, name }) => ({ kind: "service" as const, id, name })),
    ...projects.map(({ id, title }) => ({ kind: "project" as const, id, name: title })),
    ...skills.map(({ name }, index) => ({ kind: "skill" as const, id: String(index + 1), name })),
  ].filter(({ name }) => name.trim().length > 1);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Short names such as "Go" are words of a language too, so their case has to match. */
const isShort = (name: string) => name.length < 5;

export type Marker = (text: string) => TextPart[];

/**
 * Splits a text at the names of lines. Names are compared as whole words, and the
 * longest one wins: "Website Development" is not a mention of a skill "Website".
 */
export function createMarker(lines: Line[]): Marker {
  if (lines.length === 0) return (text) => [{ text }];
  const byName = new Map<string, Line>();
  for (const line of lines) {
    const key = isShort(line.name) ? line.name : line.name.toLowerCase();
    if (!byName.has(key)) byName.set(key, line);
  }
  const names = [...new Set(lines.map(({ name }) => name))].sort((a, b) => b.length - a.length).map(escape);
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return (text) => {
    const parts: TextPart[] = [];
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      const line = byName.get(match[0]) ?? (isShort(match[0]) ? undefined : byName.get(match[0].toLowerCase()));
      if (!line) continue;
      if (match.index > last) parts.push({ text: text.slice(last, match.index) });
      parts.push({ text: match[0], line });
      last = match.index + match[0].length;
    }
    if (last < text.length || parts.length === 0) parts.push({ text: text.slice(last) });
    return parts;
  };
}

/** The lines that a text names, each once, in the order of the text. */
export function namedLines(text: string, mark: Marker): Line[] {
  const found = new Map<string, Line>();
  for (const { line } of mark(text)) if (line) found.set(lineAnchor(line), line);
  return [...found.values()];
}

/**
 * Marks lines of the page. The marker waits until the visitor can see the line, or it
 * would run where nobody looks.
 */
export function createPageMarks() {
  const lines = new Map<string, HTMLElement>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        target.setAttribute("data-marked", "");
        observer.unobserve(target);
      }
    },
    { rootMargin: "0px 0px -10% 0px" },
  );
  /** Marks exactly these lines. The ones that are marked already stay as they are. */
  const show = (anchors: string[]) => {
    for (const [anchor, line] of lines) {
      if (anchors.includes(anchor)) continue;
      observer.unobserve(line);
      line.removeAttribute("data-marked");
      lines.delete(anchor);
    }
    for (const anchor of anchors) {
      const line = document.getElementById(anchor);
      if (!line || lines.has(anchor)) continue;
      lines.set(anchor, line);
      observer.observe(line);
    }
  };
  return { show, clear: () => show([]) };
}
