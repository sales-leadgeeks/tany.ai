import { type ReactNode, ViewTransition } from "react";

type MorphProps = {
  name: string;
  /** False for a text that breaks into other lines there: it moves, but keeps its size. */
  grows?: boolean;
  children: ReactNode;
};

/**
 * The same thing in a list and in its detail. When one takes the place of the other in a
 * transition, it moves and grows from there to here. The name has to be unique on a page.
 */
export function Morph({ name, grows = true, children }: MorphProps) {
  return (
    <ViewTransition name={name} share={grows ? "morph" : "carry"} default="none">
      {children}
    </ViewTransition>
  );
}
