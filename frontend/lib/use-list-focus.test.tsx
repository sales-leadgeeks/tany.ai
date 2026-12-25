import { describe, expect, it } from "vitest";

import { render, screen } from "@/tests/helpers/render";
import { useRef } from "react";

import { useListFocus } from "./use-list-focus";

function List({ ids }: { ids: string[] }) {
  const listRef = useRef<HTMLUListElement>(null);
  useListFocus(listRef, ids);
  return (
    <>
      <ul ref={listRef}>
        {ids.map((id) => (
          <li key={id} data-line={id}>
            <button>open {id}</button>
            <button>delete {id}</button>
          </li>
        ))}
      </ul>
      <input aria-label="elsewhere" />
    </>
  );
}
const button = (name: string) => screen.getByRole("button", { name });

describe("useListFocus", () => {
  it("moves on to the same control of the next line, or of the last one", () => {
    const { rerender } = render(<List ids={["a", "b", "c"]} />);
    button("delete b").focus();
    rerender(<List ids={["a", "c"]} />);
    expect(button("delete c")).toHaveFocus();
    rerender(<List ids={["a"]} />);
    expect(button("delete a")).toHaveFocus();
    rerender(<List ids={[]} />);
    expect(document.body).toHaveFocus();
  });

  it("leaves the focus alone when it went somewhere else", () => {
    const { rerender } = render(<List ids={["a", "b"]} />);
    button("delete b").focus();
    screen.getByLabelText("elsewhere").focus();
    rerender(<List ids={["a"]} />);
    expect(screen.getByLabelText("elsewhere")).toHaveFocus();
    screen.getByLabelText("elsewhere").blur();
    rerender(<List ids={["b"]} />);
    expect(document.body).toHaveFocus();
  });
});
