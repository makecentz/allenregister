import type { CatalogItem } from "@/lib/catalog";

const STANDARD_CLAY = "https://www.standardclay.com/cdn/shop/files/";
const claySamples = [
  ["308 Brooklyn Red", `${STANDARD_CLAY}308_6_1200x1200.jpg?v=1683807401`],
  ["112 Brown", `${STANDARD_CLAY}112_C6_1e116a0c-6380-4f8e-b672-c17e7e30d220_1200x1200.jpg?v=1683743580`],
  ["266 Umbria", `${STANDARD_CLAY}266_C5_d6e906ee-158d-4129-8551-97fd5d2cfdad_1200x1200.jpg?v=1683744569`],
  ["182 Angel White", "https://cdn.shopify.com/s/files/1/0039/8177/0841/files/182_C6_e1485917-1e19-40b3-98e7-1820b86effc5.jpg?v=1683743749"],
] as const;

export function ProductArtwork({ product }: { product: CatalogItem }) {
  if (!product.image_path && product.slug === "clay-308-112-266-182") {
    return (
      <div className="product-art-samples" aria-label="Fired clay samples">
        {claySamples.map(([label, url]) => (
          <figure key={label}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" src={url} loading="lazy" />
            <figcaption>{label}</figcaption>
          </figure>
        ))}
      </div>
    );
  }
  const image = product.image_path || (product.slug === "porcelain-213"
    ? `${STANDARD_CLAY}213_C6_0a887b51-caf4-4b1a-8690-1cc54b9c8fbf_1200x1200.jpg?v=1683744134`
    : null);
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="product-art-photo" alt={product.title} src={image} loading="lazy" />
  ) : <span>{product.audience ?? "Shop"}</span>;
}
