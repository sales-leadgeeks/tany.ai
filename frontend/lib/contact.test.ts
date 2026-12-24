import { describe, expect, it } from "vitest";

import { whatsAppLink } from "./contact";

describe("whatsAppLink", () => {
  it.each([
    ["+62 812-0000-0000", "https://wa.me/6281200000000"],
    ["0812 0000 0000", "https://wa.me/6281200000000"],
    ["(65) 6123 4567", "https://wa.me/6561234567"],
    ["", null],
    [undefined, null],
    ["ext. 12", null],
  ])("%s", (phone, expected) => {
    expect(whatsAppLink(phone)).toBe(expected);
  });
});
