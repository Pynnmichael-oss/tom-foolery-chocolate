import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GiftSetBuilder } from "@/components/gift-builder/GiftSetBuilder";
import { ProductGallery } from "@/components/commerce/ProductGallery";
import { ProductDescription } from "@/components/commerce/ProductDescription";
import { Preheader, Headline } from "@/components/ui/typography";
import { getGiftBuilderConfig, type GiftBuilderConfig } from "@/lib/gift-builder/queries";
import { LIMITED_RELEASES, type LimitedReleaseSlug } from "@/lib/gift-builder/sets";
import { findVariant } from "@/lib/gift-builder/cart-line";
import { formatMoney, shopifyImageAtWidth } from "@/lib/shopify/format";
import { BASE_OPEN_GRAPH } from "@/lib/site";

// Only the slugs in LIMITED_RELEASES exist; anything else 404s.
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(LIMITED_RELEASES).map((slug) => ({ slug }));
}

function releaseFor(slug: string) {
  return slug in LIMITED_RELEASES ? LIMITED_RELEASES[slug as LimitedReleaseSlug] : null;
}

export async function generateMetadata(props: PageProps<"/gifts/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const release = releaseFor(slug);
  const config = release ? await getGiftBuilderConfig(release.handle) : null;
  if (!release || !config) return { title: "Not Found", robots: { index: false, follow: false } };

  // Shopify's "Search engine listing" fields win when written, as on the PDP.
  const title = config.seo.title ? { absolute: config.seo.title } : config.title;
  const description = config.seo.description ?? config.description.slice(0, 155);
  const image = config.images[0] ?? config.image;
  const shareImage = image
    ? shopifyImageAtWidth({ url: image.url, width: image.width ?? undefined, height: image.height ?? undefined }, 1200)
    : null;

  return {
    title,
    description,
    alternates: { canonical: `/gifts/${slug}` },
    // Link-only until launch: no search listing (see LIMITED_RELEASES).
    // `follow` stays on so a crawler that does land here can still reach
    // the rest of the site.
    robots: release.indexable ? undefined : { index: false, follow: true },
    // The preview card when the link is pasted into email/Slack/social —
    // matters most for a link that's shared by hand.
    openGraph: {
      ...BASE_OPEN_GRAPH,
      url: `/gifts/${slug}`,
      title: config.seo.title ?? config.title,
      description,
      images: shareImage ? [{ ...shareImage, alt: image?.altText || config.title }] : undefined,
    },
  };
}

/** Lowest available price across sizes (unwrapped), for "From $20". */
function fromPrice(config: GiftBuilderConfig) {
  const prices = config.sizes
    .map((s) => findVariant(config, s, false))
    .filter((v) => v?.availableForSale)
    .map((v) => v!.price);
  if (prices.length === 0) return null;
  const min = prices.reduce((a, b) => (Number(b.amount) < Number(a.amount) ? b : a));
  return prices.length > 1 ? `From ${formatMoney(min)}` : formatMoney(min);
}

/**
 * /gifts/[slug] — a limited-release gift product (e.g. the First Crush
 * Valentine's bon bons): the product's photo gallery and full copy, like
 * a PDP, with the gift set builder's size, seasonal band, wrap and note
 * steps. Adds to the cart exactly like /gifts/build (lib/gift-builder/
 * cart-line.ts), so packing slips and ShipStation work the same way.
 *
 * The bands come from the product's own `gift_builder.bands` metafield,
 * so a release gets its seasonal set by listing those band entries there.
 * All of them show at once (no occasion step), whatever their category,
 * so an evergreen band like Black & White Bow can sit alongside them.
 *
 * Not linked from the nav, footer, shop grid or sitemap — see
 * LIMITED_RELEASES in lib/gift-builder/sets.ts. 404s until the product
 * is published to the Headless channel with its contents set up.
 */
export default async function LimitedReleasePage(props: PageProps<"/gifts/[slug]">) {
  const { slug } = await props.params;
  const release = releaseFor(slug);
  if (!release) notFound();
  const config = await getGiftBuilderConfig(release.handle);
  if (!config) notFound();

  const images = config.images.length > 0 ? config.images : config.image ? [config.image] : [];
  const price = fromPrice(config);

  return (
    <main id="main-content" className="px-fluid-md py-fluid-xl">
      <div className="mx-auto grid max-w-6xl gap-fluid-xl md:grid-cols-2 md:gap-fluid-2xl">
        {/* Gallery stays in view while the builder scrolls past on desktop. */}
        <div className="md:sticky md:top-28 md:self-start">
          <ProductGallery images={images} title={config.title} />
        </div>

        <div className="flex min-w-0 flex-col gap-fluid-lg">
          <div className="flex flex-col gap-fluid-md">
            <Preheader>{release.preheader}</Preheader>
            <Headline as="h1" size="md">
              {config.title}
            </Headline>
            {price ? <p className="font-sans text-lg text-fg/80">{price}</p> : null}
            <ProductDescription product={config} />
          </div>

          <GiftSetBuilder config={config} notePlaceholder={release.notePlaceholder} showAllBands />
        </div>
      </div>
    </main>
  );
}
