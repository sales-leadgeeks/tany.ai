import { Fragment, type ReactNode } from "react";
import { clsx } from "clsx";

import { type Line, lineAnchor, type Marker } from "@/lib/marks";

// A deliberately small Markdown subset for assistant answers: paragraphs, bold,
// italic, inline code, code blocks, headings, lists and links. The model's output
// is untrusted, so it only ever becomes React elements and text: there is no HTML
// path to escape from, and link targets are limited to safe protocols.

const SAFE_URL = /^(https?:\/\/|mailto:|tel:)/i;

const INLINE = new RegExp(
  [
    String.raw`\\([\\\`*_\[\]()#+.!-])`, // 1: escaped character
    "`([^`\\n]+)`", // 2: code
    String.raw`\[([^\[\]\n]+)\]\(([^()\s]+)\)`, // 3, 4: link text and target
    String.raw`(\*\*|__)(?=\S)(.+?)(?<=\S)\5`, // 5, 6: bold
    String.raw`(?<![\w*])([*_])(?=[^\s*_])([^\n]*?[^\s*_])\7(?![\w*])`, // 7, 8: italic
    String.raw`(https?:\/\/[^\s<>()\[\]]*[^\s<>()\[\].,;:!?'"*_])`, // 9: bare link
  ].join("|"),
  "g",
);

/** How plain text becomes elements: as it is, or with the names of lines marked. */
type RenderText = (text: string, key: number) => ReactNode;

const plain: RenderText = (text) => text;

function marked(mark: Marker, drawn: boolean, linkTo: (line: Line) => string): RenderText {
  return function renderMarked(text, key) {
    const parts = mark(text);
    if (parts.length === 1 && !parts[0].line) return text;
    return (
      <Fragment key={`text-${key}`}>
        {parts.map(({ text: part, line }, index) =>
          line ? (
            <a
              key={index}
              href={linkTo(line)}
              data-kind={line.kind}
              className={clsx("mark font-semibold hover:underline hover:underline-offset-4", drawn && "mark-drawn")}
            >
              {part}
            </a>
          ) : (
            part
          ),
        )}
      </Fragment>
    );
  };
}

function renderLink(href: string, children: ReactNode, key: number): ReactNode {
  if (!SAFE_URL.test(href)) {
    return <Fragment key={key}>{children}</Fragment>;
  }
  return (
    <a
      key={key}
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="font-semibold break-words underline underline-offset-4"
    >
      {children}
    </a>
  );
}

function renderInline(text: string, renderText: RenderText): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) nodes.push(renderText(text.slice(last, match.index), last));
    last = match.index + match[0].length;
    const key = match.index;
    if (match[1] !== undefined) nodes.push(match[1]);
    else if (match[2] !== undefined) {
      nodes.push(
        <code key={key} className="rounded-mark bg-ask-field px-1 py-0.5 font-mono text-[0.9em]">
          {match[2]}
        </code>,
      );
      // A link inside a link is not possible, so names in it stay unmarked.
    } else if (match[4] !== undefined) nodes.push(renderLink(match[4], renderInline(match[3], plain), key));
    else if (match[6] !== undefined) nodes.push(<strong key={key}>{renderInline(match[6], renderText)}</strong>);
    else if (match[8] !== undefined) nodes.push(<em key={key}>{renderInline(match[8], renderText)}</em>);
    else if (match[9] !== undefined) nodes.push(renderLink(match[9], match[9], key));
  }
  if (last < text.length) nodes.push(renderText(text.slice(last), last));
  return nodes;
}

type ListItem = { text: string; children: ListBlock[] };
type ListBlock = { type: "list"; ordered: boolean; start: number; items: ListItem[] };
type Block =
  | ListBlock
  | { type: "code"; text: string }
  | { type: "heading"; text: string }
  | { type: "rule" }
  | { type: "paragraph"; lines: string[] };

const LIST_ITEM = /^(\s*)(?:[-*+•]|(\d{1,9})[.)])\s+(.*)$/;

function parseList(lines: string[], from: number): [ListBlock, number] {
  const first = lines[from].match(LIST_ITEM)!;
  const indent = first[1].length;
  const list: ListBlock = {
    type: "list",
    ordered: first[2] !== undefined,
    start: Number(first[2] ?? 1),
    items: [],
  };
  let index = from;
  while (index < lines.length) {
    const line = lines[index];
    const match = line.match(LIST_ITEM);
    if (!match) {
      if (line.trim() === "") {
        // A blank line only continues the list when another item follows.
        const next = lines[index + 1]?.match(LIST_ITEM);
        if (next && next[1].length >= indent) {
          index += 1;
          continue;
        }
        break;
      }
      // An indented line belongs to the current item.
      if (!/^\s{2,}/.test(line)) break;
      list.items[list.items.length - 1].text += ` ${line.trim()}`;
      index += 1;
      continue;
    }
    const depth = match[1].length;
    if (depth < indent) break;
    if (depth > indent + 1 && list.items.length > 0) {
      const [child, next] = parseList(lines, index);
      list.items[list.items.length - 1].children.push(child);
      index = next;
      continue;
    }
    if ((match[2] !== undefined) !== list.ordered) break;
    list.items.push({ text: match[3], children: [] });
    index += 1;
  }
  return [list, index];
}

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line.trim() === "") {
      index += 1;
    } else if (/^\s*```/.test(line)) {
      const body: string[] = [];
      index += 1;
      // An unclosed fence runs to the end, which is what streaming needs.
      while (index < lines.length && !/^\s*```/.test(lines[index])) body.push(lines[index++]);
      index += 1;
      blocks.push({ type: "code", text: body.join("\n") });
    } else if (/^\s*#{1,6}\s+/.test(line)) {
      blocks.push({ type: "heading", text: line.replace(/^\s*#{1,6}\s+/, "").replace(/\s+#+\s*$/, "") });
      index += 1;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ type: "rule" });
      index += 1;
    } else if (LIST_ITEM.test(line)) {
      const [list, next] = parseList(lines, index);
      blocks.push(list);
      index = next;
    } else {
      const paragraph: string[] = [];
      while (index < lines.length && lines[index].trim() !== "" && !/^\s*(```|#{1,6}\s)/.test(lines[index]) && !LIST_ITEM.test(lines[index])) {
        paragraph.push(lines[index++].trim());
      }
      blocks.push({ type: "paragraph", lines: paragraph });
    }
  }
  return blocks;
}

function renderList(list: ListBlock, key: number, renderText: RenderText): ReactNode {
  const items = list.items.map((item, index) => (
    <li key={index}>
      {renderInline(item.text, renderText)}
      {item.children.map((child, childKey) => renderList(child, childKey, renderText))}
    </li>
  ));
  const className = "space-y-1 pl-5";
  return list.ordered ? (
    <ol key={key} start={list.start} className={clsx(className, "list-decimal")}>
      {items}
    </ol>
  ) : (
    <ul key={key} className={clsx(className, "list-disc")}>
      {items}
    </ul>
  );
}

function renderBlock(block: Block, key: number, renderText: RenderText): ReactNode {
  switch (block.type) {
    case "list":
      return renderList(block, key, renderText);
    case "code":
      return (
        <pre key={key} className="overflow-x-auto rounded-control bg-ask-field p-3 font-mono text-small">
          <code>{block.text}</code>
        </pre>
      );
    case "heading":
      // Not a heading element: the answer must not change the page outline.
      return (
        <p key={key} className="font-semibold">
          {renderInline(block.text, renderText)}
        </p>
      );
    case "rule":
      return <hr key={key} className="border-current opacity-40" />;
    case "paragraph":
      return (
        <p key={key} className="break-words">
          {block.lines.map((line, index) => (
            <Fragment key={index}>
              {index > 0 ? <br /> : null}
              {renderInline(line, renderText)}
            </Fragment>
          ))}
        </p>
      );
  }
}

/**
 * Closes or drops a bold marker whose end has not arrived yet. Without it an answer that
 * is being written shows asterisks and changes its shape when they close.
 */
export function settleMarkdown(text: string): string {
  if ((text.match(/\*\*/g)?.length ?? 0) % 2 === 0) return text.replace(/(?<!\*)\*$/, "");
  return /\*\*\s*$/.test(text) ? text.replace(/\*\*\s*$/, "") : `${text.replace(/\*$/, "").trimEnd()}**`;
}

type MarkdownProps = {
  text: string;
  className?: string;
  /** Finds the names of lines on the page. */
  mark?: Marker;
  /** The marker runs over a name when it appears. */
  drawn?: boolean;
  /** Where a name leads to. Default: the line on the same page. */
  linkTo?: (line: Line) => string;
};

const toLine = (line: Line) => `#${lineAnchor(line)}`;

export function Markdown({ text, className, mark, drawn = false, linkTo = toLine }: MarkdownProps) {
  const renderText = mark ? marked(mark, drawn, linkTo) : plain;
  return <div className={clsx("space-y-3", className)}>{parseBlocks(text).map((block, key) => renderBlock(block, key, renderText))}</div>;
}
