/**
 * A tiny, safe formatter for event descriptions typed by staff in a plain
 * textarea. It never produces HTML strings: it returns tokens that a React
 * component renders, so nothing the admin types can inject markup.
 *
 * Supported:
 * - Blank line = new paragraph; single line break = line break
 * - Lines starting with "- " or "* " = bullet list
 * - **bold** and *italic*
 * - [link text](https://example.com)
 * - Bare https:// / www. links, email addresses and phone numbers become links
 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "link"; href: string; children: Inline[]; external: boolean }
  | { type: "br" };

export type Block =
  | { type: "paragraph"; children: Inline[] }
  | { type: "list"; items: Inline[][] };

/** Only web, email and phone links are allowed; anything else is dropped. */
export function safeHref(raw: string): string | null {
  const value = raw.trim();
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(value)) return value;
  if (/^tel:\+?[\d\s().-]{7,}$/i.test(value)) return value.replace(/\s+/g, "");
  const withScheme = /^www\./i.test(value) ? `https://${value}` : value;
  try {
    const url = new URL(withScheme);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    return null;
  }
  return null;
}

// Order matters: markdown links, then bold, italic, bare URLs, emails, phones.
const INLINE =
  /\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*|(?<![\w*])\*([^*\n]+)\*(?![\w*])|((?:https?:\/\/|www\.)[^\s<>()]+[^\s<>().,;:!?'"])|([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})|((?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4})/gi;

function pushText(out: Inline[], text: string) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last?.type === "text") last.text += text;
  else out.push({ type: "text", text });
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0;
    pushText(out, text.slice(index, start));
    index = start + match[0].length;
    const [whole, linkText, linkHref, bold, italic, url, email, phone] = match;
    if (linkText !== undefined) {
      const href = safeHref(
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(linkHref) ? `mailto:${linkHref}` : linkHref,
      );
      if (href)
        out.push({ type: "link", href, external: /^https?:/.test(href), children: parseInline(linkText) });
      else pushText(out, linkText);
    } else if (bold !== undefined) {
      out.push({ type: "strong", children: parseInline(bold) });
    } else if (italic !== undefined) {
      out.push({ type: "em", children: parseInline(italic) });
    } else if (url !== undefined) {
      const href = safeHref(url);
      if (href) out.push({ type: "link", href, external: true, children: [{ type: "text", text: url }] });
      else pushText(out, whole);
    } else if (email !== undefined) {
      out.push({ type: "link", href: `mailto:${email}`, external: false, children: [{ type: "text", text: email }] });
    } else if (phone !== undefined) {
      const digits = phone.replace(/\D/g, "");
      out.push({
        type: "link",
        href: `tel:+${digits.length === 10 ? `1${digits}` : digits}`,
        external: false,
        children: [{ type: "text", text: phone }],
      });
    } else {
      pushText(out, whole);
    }
  }
  pushText(out, text.slice(index));
  return out;
}

const BULLET = /^\s*[-*•]\s+/;

export function parseRichText(source: string | null | undefined): Block[] {
  if (!source?.trim()) return [];
  const blocks: Block[] = [];
  for (const chunk of source.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n").filter((line) => line.trim());
    let paragraph: string[] = [];
    let list: string[] = [];
    const flushParagraph = () => {
      if (!paragraph.length) return;
      const children: Inline[] = [];
      paragraph.forEach((line, i) => {
        if (i) children.push({ type: "br" });
        children.push(...parseInline(line.trim()));
      });
      blocks.push({ type: "paragraph", children });
      paragraph = [];
    };
    const flushList = () => {
      if (!list.length) return;
      blocks.push({ type: "list", items: list.map((line) => parseInline(line)) });
      list = [];
    };
    for (const line of lines) {
      if (BULLET.test(line)) {
        flushParagraph();
        list.push(line.replace(BULLET, "").trim());
      } else {
        flushList();
        paragraph.push(line);
      }
    }
    flushParagraph();
    flushList();
  }
  return blocks;
}

/** Plain text for meta descriptions: formatting marks removed. */
export function plainText(source: string | null | undefined, max = 200) {
  const text = (source ?? "")
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
