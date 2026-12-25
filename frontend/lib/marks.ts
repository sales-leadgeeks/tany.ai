import type { KnowledgeBase } from "./knowledge";

export type LineKind = "service" | "project" | "skill";

/** A line of the page that an answer can name. */
export type Line = { kind: LineKind; id: string; name: string };

export type TextPart = { text: string; line?: Line };

/** The id of a line in the page, which is also the target of links to it. */
export const lineAnchor = ({ kind, id }: Pick<Line, "kind" | "id">) => `${kind}-${id}`;

/** Everything on the page that has a name. Skills have no id of their own. */
export function linesOf({ services, projects, skills }: Pick<KnowledgeBase, "services" | "projects" | "skills">): Line[] {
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
