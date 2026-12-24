import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { StringListInput } from "../StringListInput";

function Harness({ initial }: { initial: string[] }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <StringListInput
        label="Teknologi"
        itemLabel="Teknologi"
        addLabel="Tambah teknologi"
        value={value}
        onChange={setValue}
        errors={{ length: 2, 1: { message: "Terlalu panjang" } }}
      />
      <output>{JSON.stringify(value)}</output>
    </>
  );
}

describe("StringListInput", () => {
  it("edits, adds and removes plain strings", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Go", "Next.js"]} />);

    await user.type(screen.getByLabelText("Teknologi 1"), "lang");
    await user.click(screen.getByRole("button", { name: "Tambah teknologi" }));
    await user.type(screen.getByLabelText("Teknologi 3"), "Postgres");
    await user.click(screen.getByRole("button", { name: "Hapus Teknologi 2" }));

    expect(screen.getByRole("status")).toHaveTextContent('["Golang","Postgres"]');
  });

  it("shows the validation message of the item it belongs to", () => {
    render(<Harness initial={["Go", "x".repeat(40)]} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Terlalu panjang");
  });
});
