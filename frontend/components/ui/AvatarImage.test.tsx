import { fireEvent, render, screen } from "@/tests/helpers/render";
import { describe, expect, it } from "vitest";

import { AvatarImage } from "./AvatarImage";

describe("AvatarImage", () => {
  it("shows initials after an error event", () => {
    render(<AvatarImage src="https://example.com/a.png" alt="Avatar" name="Budi Santoso" width={40} height={40} />);
    fireEvent.error(screen.getByAltText("Avatar"));
    expect(screen.getByText("BS")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Avatar" })?.tagName).toBe("DIV");
  });

  it("shows the image again when src changes", () => {
    const { rerender } = render(
      <AvatarImage src="https://example.com/a.png" alt="Avatar" name="Budi Santoso" width={40} height={40} />,
    );
    fireEvent.error(screen.getByAltText("Avatar"));
    expect(screen.getByText("BS")).toBeInTheDocument();
    rerender(<AvatarImage src="https://example.com/b.png" alt="Avatar" name="Budi Santoso" width={40} height={40} />);
    expect(screen.queryByText("BS")).not.toBeInTheDocument();
    expect(screen.getByAltText("Avatar").tagName).toBe("IMG");
  });
});
