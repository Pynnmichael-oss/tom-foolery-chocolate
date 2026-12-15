import type { Stockist } from "@/lib/stockists/types";
import { JsonLd } from "./JsonLd";

/**
 * ItemList of the shops a page lists, one Store per ListItem, in the
 * order the page shows them. Built from the same Stockist objects the
 * page renders, so the markup can't list a shop (or an address, site or
 * phone) the visitor can't see. A shop without a verified street gets a
 * town-only address, exactly as on the page.
 */
export function StockistListJsonLd({ name, stores }: { name: string; stores: Stockist[] }) {
  if (stores.length === 0) return null;

  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "ItemList",
        name,
        numberOfItems: stores.length,
        itemListElement: stores.map((store, index) => ({
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Store",
            name: store.name,
            address: {
              "@type": "PostalAddress",
              ...(store.street ? { streetAddress: store.street } : {}),
              addressLocality: store.city,
              addressRegion: store.state,
              // StockistDetails only prints the ZIP alongside a street.
              ...(store.street ? { postalCode: store.zip } : {}),
              addressCountry: "US",
            },
            ...(store.website ? { url: store.website } : {}),
            ...(store.phone ? { telephone: store.phone } : {}),
          },
        })),
      }}
    />
  );
}
