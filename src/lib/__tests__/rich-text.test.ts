import { describe, expect, it } from "vitest";
import { parseInline, parseRichText, plainText, safeHref } from "@/lib/rich-text";

describe("safeHref", () => {
  it("allows web, email and phone links only", () => {
    expect(safeHref("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeHref("www.example.com")).toBe("https://www.example.com/");
    expect(safeHref("mailto:box@allenslane.org")).toBe("mailto:box@allenslane.org");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,hi")).toBeNull();
  });
});

describe("parseInline", () => {
  it("turns bare links, emails and phone numbers into links", () => {
    const nodes = parseInline("Visit https://pretzeltheater.org. Email info@allenslane.org or call 215-248-0546.");
    const links = nodes.filter((node) => node.type === "link");
    expect(links.map((link) => link.type === "link" && link.href)).toEqual([
      "https://pretzeltheater.org/",
      "mailto:info@allenslane.org",
      "tel:+12152480546",
    ]);
    // Trailing period stays as text, not part of the URL.
    expect(nodes[2]).toEqual({ type: "text", text: ". Email " });
  });

  it("supports [text](url), bold and italic", () => {
    expect(parseInline("[Cast list](https://x.org/cast) is **out** *now*")).toEqual([
      { type: "link", href: "https://x.org/cast", external: true, children: [{ type: "text", text: "Cast list" }] },
      { type: "text", text: " is " },
      { type: "strong", children: [{ type: "text", text: "out" }] },
      { type: "text", text: " " },
      { type: "em", children: [{ type: "text", text: "now" }] },
    ]);
  });

  it("drops unsafe markdown links but keeps their text", () => {
    expect(parseInline("[click](javascript:void0)")).toEqual([{ type: "text", text: "click" }]);
  });
});

describe("parseRichText", () => {
  it("splits paragraphs, line breaks and bullet lists", () => {
    const blocks = parseRichText("Line one\nLine two\n\n- First\n- Second\n\nThe end");
    expect(blocks.map((block) => block.type)).toEqual(["paragraph", "list", "paragraph"]);
    expect(blocks[0]).toEqual({
      type: "paragraph",
      children: [{ type: "text", text: "Line one" }, { type: "br" }, { type: "text", text: "Line two" }],
    });
    expect(blocks[1].type === "list" && blocks[1].items.length).toBe(2);
  });

  it("returns nothing for empty text", () => {
    expect(parseRichText("  \n ")).toEqual([]);
  });
});

describe("plainText", () => {
  it("strips formatting and shortens", () => {
    expect(plainText("**Big** [show](https://x.org) tonight")).toBe("Big show tonight");
    expect(plainText("a".repeat(300), 10)).toBe("aaaaaaaaa…");
  });
});
