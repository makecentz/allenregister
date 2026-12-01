import { Fragment, type ReactNode } from "react";
import { parseRichText, type Inline } from "@/lib/rich-text";

function renderInline(nodes: Inline[]): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.type) {
      case "text":
        return <Fragment key={index}>{node.text}</Fragment>;
      case "br":
        return <br key={index} />;
      case "strong":
        return <strong key={index}>{renderInline(node.children)}</strong>;
      case "em":
        return <em key={index}>{renderInline(node.children)}</em>;
      case "link":
        return node.external ? (
          <a href={node.href} key={index} rel="noopener noreferrer nofollow" target="_blank">
            {renderInline(node.children)}
          </a>
        ) : (
          <a href={node.href} key={index}>
            {renderInline(node.children)}
          </a>
        );
    }
  });
}

/** Renders staff-written text with paragraphs, bullets, bold and clickable links. */
export function RichText({ source, className }: { source: string | null | undefined; className?: string }) {
  const blocks = parseRichText(source);
  if (!blocks.length) return null;
  return (
    <div className={className}>
      {blocks.map((block, index) =>
        block.type === "paragraph" ? (
          <p key={index}>{renderInline(block.children)}</p>
        ) : (
          <ul key={index}>
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{renderInline(item)}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
