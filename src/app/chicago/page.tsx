import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Preheader, Headline, BodyText } from "@/components/ui/typography";
import { buttonClasses } from "@/components/ui/buttonClasses";
import { StockistDetails } from "@/components/stockists/StockistDetails";
import { BreadcrumbJsonLd } from "@/components/seo/BreadcrumbJsonLd";
import { JsonLd } from "@/components/seo/JsonLd";
import { getChicagoStockists, type StockistGroup } from "@/lib/stockists";
import { getProduct } from "@/lib/shopify/queries";
import { formatMoney, shopifyImageAtWidth } from "@/lib/shopify/format";
import { BASE_OPEN_GRAPH, DEFAULT_OG_IMAGE } from "@/lib/site";

/** The Malört Caramels product in Shopify. */
const MALORT_HANDLE = "malort_caramel";
const MALORT_PATH = `/shop/${MALORT_HANDLE}`;

const TITLE = "Malört Caramels & Chicago Shops";
const DESCRIPTION =
  "Malört caramels, handcrafted in Chicago. Plus where to find our small-batch chocolate bars around town.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/chicago" },
  openGraph: {
    ...BASE_OPEN_GRAPH,
    url: "/chicago",
    title: TITLE,
    description: DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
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
 * /chicago — a landing page for Chicago searches ("malort caramels",
 * "chocolate shop chicago", "where to buy malort chocolate"). Two jobs:
 * sell the Malört Caramels (Shopify product `malort_caramel`), and list
 * the Chicagoland shops that carry Tom Foolery.
 *
 * The shops come from the same Google Sheet as /find-us
 * (getChicagoStockists → getStockists), so a store added to or dropped
 * from the sheet changes here too, within the hour. Rendered as a plain
 * server list, not the interactive map, so crawlers can read every name.
 */
export default async function ChicagoPage() {
  const [product, stores] = await Promise.all([
    getProduct(MALORT_HANDLE).catch(() => null),
    getChicagoStockists(),
  ]);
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

  const faqs = [
    {
      q: "Where can I buy Malört caramels in Chicago?",
      a: "Online only — order them here and we'll ship them to you anywhere in Chicago (or anywhere else in the U.S.). You won't find them in shops.",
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
      a: "Yes — every bar and caramel is handcrafted in small batches in Chicago, with 100% real chocolate.",
    },
  ];

  return (
    <main id="main-content" className="flex min-h-dvh w-full flex-col">
      <BreadcrumbJsonLd crumbs={[{ name: "Chicago", path: "/chicago" }]} />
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
          Malört Caramels, From Chicago With Love (and Bitterness)
        </Headline>
        <BodyText size="lg" className="max-w-2xl text-fg/80">
          Chicago&rsquo;s most divisive shot, folded into a gooey, handmade caramel.
        </BodyText>
        <div className="flex flex-wrap justify-center gap-fluid-sm pt-fluid-xs">
          <Link href={MALORT_PATH} className={buttonClasses("primary")}>
            Shop Malört Caramels
          </Link>
          <a href="#chicago-shops" className={buttonClasses("secondary")}>
            Find Our Bars Around Town
          </a>
        </div>
      </section>

      {/* Malört feature */}
      <section className="mx-auto grid w-full max-w-6xl items-center gap-fluid-md px-fluid-md py-fluid-lg md:grid-cols-2">
        {image && (
          <div className="relative aspect-square overflow-hidden rounded-[4px] border-[1.5px] border-tf-black">
            <Image
              src={shopifyImageAtWidth(image, 1200).url}
              alt={image.altText || "Tom Foolery Malört Caramels"}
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
            Our chocolate bars are on the shelves at these Chicagoland shops, every one restocked
            in the last few months.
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
