import { describe, expect, it } from "vitest";

import { render } from "@/tests/helpers/render";

import { code, rich } from "./rich";

describe("rich", () => {
  it("replaces tags and keeps everything else as text", () => {
    const text = "Set <code>A=1</code> or <link>read this</link>. <b>No</b> <script>x</script> 1 < 2";
    const { container } = render(<p>{rich(text, { code, link: (content) => <a href="/x">{content}</a> })}</p>);
    expect(container.innerHTML).toBe(
      '<p>Set <code class="font-mono">A=1</code> or <a href="/x">read this</a>. No x 1 &lt; 2</p>',
    );
  });
});
