import { Fragment, type ReactNode } from "react";

/**
 * Renders a text with marked parts, e.g. "Set <code>PORT</code>": every tag is
 * replaced by the result of the function with its name. Tags cannot be nested.
 */
export function rich(text: string, tags: Record<string, (content: string) => ReactNode>): ReactNode {
  return text.split(/(<(\w+)>.*?<\/\2>)/g).map((part, index, parts) => {
    // The split keeps the whole tag at 1, 4, … and its name right after it.
    if (index % 3 === 2) return null;
    if (index % 3 === 0) return <Fragment key={index}>{part}</Fragment>;
    const name = parts[index + 1];
    const content = part.slice(name.length + 2, -(name.length + 3));
    return <Fragment key={index}>{tags[name]?.(content) ?? content}</Fragment>;
  });
}

/** For the names of environment variables and the like. */
export const code = (content: string) => <code className="font-mono">{content}</code>;
