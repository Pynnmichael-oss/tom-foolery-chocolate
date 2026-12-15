import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Preheader, Headline, BodyText } from "@/components/ui/typography";
import { buttonClasses } from "@/components/ui/buttonClasses";
import { StockistDetails } from "@/components/stockists/StockistDetails";
import { BreadcrumbJsonLd } from "@/components/seo/BreadcrumbJsonLd";
import { JsonLd } from "@/components/seo/JsonLd";
import { ProductJsonLd } from "@/components/seo/ProductJsonLd";
import { StockistListJsonLd } from "@/components/seo/StockistListJsonLd";
import { OutletMark } from "@/components/press/OutletMark";
import { getChicagoStockists, type StockistGroup } from "@/lib/stockists";
import { getPressMentions } from "@/lib/press";
import { getProduct } from "@/lib/shopify/queries";
import { formatMoney, shopifyImageAtWidth } from "@/lib/shopify/format";
import {
  CHICAGO_FEATURED_PRESS_URLS,
  CHICAGO_PATH,
  MALORT_HANDLE,
  MALORT_IMAGE_ALT,
  MALORT_PATH,
} from "@/lib/chicago";
import { BASE_OPEN_GRAPH, DEFAULT_OG_IMAGE } from "@/lib/site";

/** Written in full (`absolute`): the root layout's "— Tom Foolery
 * Chocolates" suffix would double the brand. */
const TITLE = "Chocolate Made in Chicago: Malört Caramels, Gifts & Where to Buy | Tom Foolery";
const SHARE_TITLE = "Chocolate Made in Chicago | Tom Foolery";
const DESCRIPTION =
  "Small-batch chocolate bars and Malört caramels, handcrafted in Chicago. Find us in shops from Andersonville to Pilsen, or ship a taste of Chicago anywhere in the U.S.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: CHICAGO_PATH },
  openGraph: {
    ...BASE_OPEN_GRAPH,
    url: CHICAGO_PATH,
    title: SHARE_TITLE,
    description: DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
  // A page-level `twitter` replaces the layout's, so the card type is
  // restated here.
  twitter: { card: "summary_large_image", title: SHARE_TITLE, description: DESCRIPTION },
};

// Same cadence as /find-us — keep equal to SHEET_REVALIDATE_SECONDS in
// src/lib/stockists/sheet.ts (route segment config has to be a literal).
export const revalidate = 3600;

/** "A, B and C" */
function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** One neighborhood (or town) and its shops. Shop names are bold text
 * rather than headings — the neighborhood is the heading that matters. */
function GroupBlock({ group }: { group: StockistGroup }) {
  return (
    <div className="mb-fluid-md break-inside-avoid border-t-[1.5px] border-tf-black pt-fluid-xs">
      <h4 className="mb-fluid-xs font-display text-2xl font-semibold text-tf-black">{group.name}</h4>
      <ul className="flex flex-col gap-fluid-sm">
        {group.stores.map((store) => (
          <li key={store.id}>
            <p className="mb-1 font-sans text-base font-black text-tf-black">{store.name}</p>
            <StockistDetails stockist={store} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function GroupSection({ title, groups }: { title: string; groups: StockistGroup[] }) {
  if (groups.length === 0) return null;
  return (
    <div className="flex flex-col gap-fluid-sm">
      <h3 className="font-sans text-sm font-black uppercase tracking-[0.075em] text-tf-black">
        {title}
      </h3>
      <div className="gap-fluid-md sm:columns-2 lg:columns-3">
        {groups.map((group) => (
          <GroupBlock key={group.name} group={group} />
        ))}
      </div>
    </div>
  );
}

/** "Lakeview (Hooley Market and POP/Culture Chicago)" */
function describeGroup(group: StockistGroup): string {
  return `${group.name} (${listNames(group.stores.map((s) => s.name))})`;
}

/**
 * /chicago — a landing page for broad Chicago searches ("chocolate made
 * in Chicago", "Chicago chocolate gifts", "Chicago food gifts to ship",
 * "where to buy Tom Foolery in Chicago"). The Malört Caramels get a
 * featured section, but the product page (/shop/malort_caramel) is the
 * one meant to rank for "Malört caramels" — this page links to it rather
 * than competing with it.
 *
 * The shops come from the same Google Sheet as /find-us
 * (getChicagoStockists → getStockists), so a store added to or dropped
 * from the sheet changes here too, within the hour. Rendered as a plain
 * server list, not the interactive map, so crawlers can read every name.
 */
export default async function ChicagoPage() {
  const [product, stores, press] = await Promise.all([
    getProduct(MALORT_HANDLE).catch(() => null),
    getChicagoStockists(),
    getPressMentions().catch(() => []),
  ]);
  const featuredPress = press.filter((m) => CHICAGO_FEATURED_PRESS_URLS.includes(m.url));
  // Every shop, in the order the page lists them — the ItemList markup
  // and the visible list come from this same data.
  const allStores = [...stores.neighborhoods, ...stores.towns].flatMap((g) => g.stores);
  const hasStores = stores.neighborhoods.length + stores.towns.length > 0;
  const whereText = [
    stores.neighborhoods.length > 0 &&
      `in ${listNames(stores.neighborhoods.map(describeGroup))}`,
    stores.towns.length > 0 &&
      `around Chicagoland in ${listNames(stores.towns.map(describeGroup))}`,
  ]
    .filter(Boolean)
    .join(", and ");
  const image = product?.images[0];
  const priceFrom = product ? formatMoney(product.priceRange.min) : null;

  // One list for both the visible FAQ and the FAQPage markup, so the
  // two can't drift apart.
  const faqs = [
    {
      q: "Where can I buy Malört caramels in Chicago?",
      a: "Online, and at our in-person markets when we're out. Order here and we'll ship anywhere in Chicago (or anywhere else in the U.S.). You won't find them on shop shelves.",
    },
    ...(hasStores
      ? [
          {
            q: "Where can I find Tom Foolery chocolate in Chicago?",
            a: `Our chocolate bars are on the shelves ${whereText}. Selection varies by shop, so call ahead if you're after a particular flavor.`,
          },
        ]
      : []),
    {
      q: "Are the caramels really made with Malört?",
      a: "Yes. They're gooey caramels infused with Malört, Chicago's famously bitter signature shot. Bitter, sweet, a little bit of a dare.",
    },
    {
      q: "Is Tom Foolery made in Chicago?",
      a: "Yes, every bar and caramel is handcrafted in small batches in Chicago, with 100% real chocolate.",
    },
    {
      q: "Can I send Tom Foolery to someone outside Chicago?",
      a: "Yes. We ship anywhere in the U.S. Build a gift set, add a note, and we'll send a little piece of Chicago their way.",
    },
  ];

  return (
    <main id="main-content" className="flex min-h-dvh w-full flex-col">
      <BreadcrumbJsonLd crumbs={[{ name: "Chicago", path: CHICAGO_PATH }]} />
      {/* The same generator (and @id) as the product page's own markup. */}
      {product && <ProductJsonLd product={product} />}
      <StockistListJsonLd name="Chicagoland shops that carry Tom Foolery" stores={allStores} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }}
      />

      {/* Hero */}
      <section className="mx-auto flex w-full max-w-4xl flex-col items-center gap-fluid-sm px-fluid-md pt-fluid-lg pb-fluid-md text-center">
        <Preheader>Made in Chicago</Preheader>
        <Headline as="h1" size="md">
          Chocolate Made in Chicago (Bitterness Optional)
        </Headline>
        <BodyText size="lg" className="max-w-2xl text-fg/80">
          Small-batch bars and Chicago&rsquo;s most divisive shot, folded into a caramel. Grab
          them around town or ship them anywhere.
        </BodyText>
        <div className="flex flex-wrap justify-center gap-fluid-sm pt-fluid-xs">
          <Link href="/shop" className={buttonClasses("primary")}>
            Shop Chicago Chocolate
          </Link>
          <a href="#chicago-shops" className={buttonClasses("secondary")}>
            Find Us Around Town
          </a>
        </div>
      </section>

      {/* Chicago pride */}
      <section className="mx-auto flex w-full max-w-3xl flex-col items-center gap-fluid-sm px-fluid-md py-fluid-lg text-center">
        <Preheader size="sm">Chicago Pride</Preheader>
        <Headline as="h2" size="sm">
          Made by Chicago, for Chicago
        </Headline>
        {/* History: WTTW Chicago Stories, "Candy Capital" (wttw.com), and the
            City of Chicago landmark report on the Mars factory. */}
        <BodyText className="text-fg/80">
          For much of the 20th century, Chicago was the candy capital of the world. At one point
          the city was home to more than a thousand candy companies, and by 1940 they were
          turning out some 556 million pounds of candy a year. Cracker Jack, Snickers,
          Lemonheads: all Chicago.
        </BodyText>
        <BodyText className="text-fg/80">
          It started small, in the kitchens of immigrant families. Emil Brach opened his Palace of
          Sweets on North Avenue in 1904 with one kettle, then built a sprawling factory on the
          West Side.
        </BodyText>
        <BodyText className="text-fg/80">
          Then a lot of it left. Mergers and rising costs moved the big names out, and today
          Brach&rsquo;s is made in Mexico.
        </BodyText>
        <BodyText className="text-fg/80">
          So we make every bar on that same West Side, because we love it here. Buying from a
          Chicago maker keeps the work, and the know-how, in the city. Thanks for keeping Chicago
          sweet.
        </BodyText>
      </section>

      {/* Malört feature */}
      <section className="mx-auto grid w-full max-w-6xl items-center gap-fluid-md px-fluid-md py-fluid-lg md:grid-cols-2">
        {image && (
          <div className="relative aspect-square overflow-hidden rounded-[4px] border-[1.5px] border-tf-black">
            <Image
              src={shopifyImageAtWidth(image, 1200).url}
              alt={image.altText || MALORT_IMAGE_ALT}
              fill
              sizes="(min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
          </div>
        )}
        <div className={`flex flex-col gap-fluid-sm ${image ? "" : "md:col-span-2 items-center text-center"}`}>
          <Preheader size="sm">The Chicago Original</Preheader>
          <Headline as="h2" size="sm">
            Malört Caramels
          </Headline>
          <BodyText className="text-fg/80">
            Every Chicagoan has a Malört story. These caramels are ours: soft, buttery caramel
            infused with Chicago&rsquo;s signature shot, so the bitter bite meets something sweet.
            Bring a box to the party and watch who&rsquo;s brave enough.
          </BodyText>
          <ul className="list-disc pl-5 font-sans text-fg/80">
            <li>Handcrafted in small batches in Chicago</li>
            <li>Comes in a 4-count or 8-count box</li>
            <li>A gift any Chicagoan (or Chicago transplant) will get</li>
          </ul>
          {priceFrom && (
            <p className="font-sans text-lg font-black text-tf-black">From {priceFrom}</p>
          )}
          <div className="flex flex-wrap gap-fluid-sm">
            <Link href={MALORT_PATH} className={buttonClasses("primary")}>
              Buy Online
            </Link>
            <Link href="/gifts/build?set=caramels" className={buttonClasses("secondary")}>
              Send as a Gift
            </Link>
          </div>
        </div>
      </section>

      {/* Why Chicago */}
      <section className="mx-auto flex w-full max-w-3xl flex-col items-center gap-fluid-sm px-fluid-md py-fluid-lg text-center">
        <Preheader size="sm">Why Chicago</Preheader>
        <Headline as="h2" size="sm">
          Made Here, On Purpose
        </Headline>
        <BodyText className="text-fg/80">
          Tom Foolery is made on Chicago&rsquo;s West Side &mdash; every bar and caramel, in
          small batches, with 100% real chocolate.
        </BodyText>
        <BodyText className="text-fg/80">
          Chicago shows up in the flavors, too: Malört caramels for the brave, and bars built to
          be shared at whatever party you&rsquo;re headed to.
        </BodyText>
        <BodyText className="text-fg/80">
          Sending Chicago out of town? We ship anywhere in the U.S., so a box of Malört caramels
          or a Build Your Own bar set makes an easy &ldquo;greetings from Chicago&rdquo; gift.
        </BodyText>
        <div className="flex flex-wrap justify-center gap-fluid-sm pt-fluid-xs">
          <Link href="/gifts/build" className={buttonClasses("primary")}>
            Build a Gift Set
          </Link>
          <Link href="/gifting" className={buttonClasses("secondary")}>
            Corporate &amp; Group Gifts
          </Link>
        </div>
        {featuredPress.length > 0 && (
          <div className="mt-fluid-sm flex flex-col items-center gap-fluid-xs border-t border-tf-black/15 pt-fluid-sm">
            <Preheader size="sm">As featured in</Preheader>
            <ul className="flex flex-wrap justify-center gap-fluid-md">
              {featuredPress.map((mention) => (
                <li key={mention.url}>
                  <a
                    href={mention.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center gap-1 text-tf-black hover:text-tf-cinnamon-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tf-cinnamon"
                  >
                    <OutletMark outlet={mention.outlet} url={mention.url} logo={mention.logo} />
                    <span className="font-sans text-sm text-fg/70 underline decoration-tf-cinnamon decoration-2 underline-offset-4">
                      {mention.headline}
                    </span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Shops */}
      <section
        id="chicago-shops"
        className="mx-auto flex w-full max-w-6xl scroll-mt-24 flex-col gap-fluid-md px-fluid-md py-fluid-lg"
      >
        <div className="flex flex-col items-center gap-fluid-xs text-center">
          <Preheader>Where&rsquo;s Tom?</Preheader>
          <Headline as="h2" size="sm">
            Where to Find Our Bars Around Town
          </Headline>
          <BodyText className="max-w-xl text-fg/80">
            Find our bars at your favorite Chicagoland shops. Selection varies, so call ahead
            if you&rsquo;re after a particular flavor.
          </BodyText>
        </div>

        <GroupSection title="Chicago Neighborhoods" groups={stores.neighborhoods} />
        <GroupSection title="Around Chicagoland" groups={stores.towns} />

        {!hasStores && (
          <BodyText className="text-center text-fg/80">
            We&rsquo;re between restocks right now — order online and we&rsquo;ll ship to you.
          </BodyText>
        )}

        <div className="flex flex-wrap justify-center gap-fluid-sm">
          <Link href="/find-us" className={buttonClasses("secondary")}>
            See the Full Map
          </Link>
          <Link href="/wholesale" className={buttonClasses("secondary")}>
            Stock Us in Your Shop
          </Link>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto flex w-full max-w-3xl flex-col gap-fluid-sm border-t border-tf-black/15 px-fluid-md py-fluid-lg">
        <Headline as="h2" size="sm" className="text-center">
          Good Questions
        </Headline>
        <dl className="flex flex-col gap-fluid-sm">
          {faqs.map((f) => (
            <div key={f.q}>
              <dt className="font-sans font-black text-tf-black">{f.q}</dt>
              <dd className="mt-1 font-sans text-fg/80">{f.a}</dd>
            </div>
          ))}
        </dl>
        <div className="flex justify-center pt-fluid-xs">
          <Link href="/shop" className={buttonClasses("primary")}>
            Shop All Chocolate
          </Link>
        </div>
      </section>
    </main>
  );
}
