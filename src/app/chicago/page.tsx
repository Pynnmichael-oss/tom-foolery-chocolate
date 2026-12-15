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
import { TextureBackground } from "@/components/ui/TextureBackground";
import {
  ChicagoMadeBadge,
  ChicagoStar,
  ChicagoStarRow,
  ChicagoTicker,
  FlagStripe,
} from "@/components/chicago/ChicagoMotifs";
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

/** Sourced in the Chicago pride section's comment. */
const CANDY_STATS = [
  { value: "1,000+", label: "Chicago candy companies" },
  { value: "556M", label: "Pounds of candy a year by 1940" },
];

const MALORT_POINTS = [
  "Handcrafted in small batches in Chicago",
  "Comes in a 4-count or 8-count box",
  "A gift any Chicagoan (or Chicago transplant) will get",
];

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
    <div className="mb-fluid-md break-inside-avoid border-t-4 border-tf-juniper pt-fluid-xs">
      <h4 className="mb-fluid-xs flex items-center gap-2 font-display text-2xl font-semibold text-tf-black">
        <ChicagoStar className="h-4 w-4 shrink-0 text-tf-cinnamon" />
        {group.name}
      </h4>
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

      {/* Hero, laid out like the Chicago flag: a light-blue stripe, the
          four red stars, and a second stripe (the ticker) below. */}
      <section className="relative w-full overflow-hidden">
        <FlagStripe />
        <ChicagoStar className="pointer-events-none absolute -left-16 top-1/3 hidden h-56 w-56 text-tf-juniper/40 md:block" />
        <ChicagoStar className="pointer-events-none absolute -right-14 bottom-6 hidden h-44 w-44 text-tf-rose/50 md:block" />
        <div className="relative mx-auto flex w-full max-w-4xl flex-col items-center gap-fluid-sm px-fluid-md py-fluid-xl text-center">
          <Preheader>Chicago Made</Preheader>
          <ChicagoStarRow starClassName="h-7 w-7 sm:h-9 sm:w-9" />
          <Headline as="h1" size="lg">
            Chocolate Made in Chicago
          </Headline>
          <BodyText size="lg" className="max-w-2xl text-fg/80">
            From small-batch chocolate bars to Chicago&rsquo;s most divisive shot in caramel form,
            we are proud to be Chicago Made. Grab them around town or ship them anywhere.
          </BodyText>
          <div className="flex flex-wrap justify-center gap-fluid-sm pt-fluid-xs">
            <Link href="/shop" className={buttonClasses("primary")}>
              Shop Chicago Chocolate
            </Link>
            <a href="#chicago-shops" className={buttonClasses("secondary")}>
              Find Us Around Town
            </a>
          </div>
        </div>
      </section>
      <ChicagoTicker />

      {/* Chicago pride */}
      <TextureBackground color="black" className="relative w-full">
        <section className="mx-auto flex w-full max-w-5xl flex-col items-center gap-fluid-md px-fluid-md py-fluid-xl text-center">
          <ChicagoStarRow starClassName="h-5 w-5" />
          <div className="flex flex-col items-center gap-fluid-xs">
            <Preheader size="sm" className="text-tf-juniper">
              Chicago Pride
            </Preheader>
            <Headline as="h2" size="md">
              Made by Chicago, for Chicago
            </Headline>
          </div>
          {/* History: WTTW Chicago Stories, "Candy Capital" (wttw.com), and the
              City of Chicago landmark report on the Mars factory. */}
          <dl className="grid w-full max-w-3xl grid-cols-2 gap-fluid-sm">
            {CANDY_STATS.map((stat) => (
              <div
                key={stat.value}
                className="flex flex-col items-center gap-1 rounded-[4px] border-[1.5px] border-tf-white/30 px-fluid-sm py-fluid-md"
              >
                {/* dt before dd for valid markup; `order` shows the number first. */}
                <dt className="order-2 font-sans text-sm font-black uppercase tracking-[0.075em]">
                  {stat.label}
                </dt>
                <dd className="order-1 font-display text-[clamp(2.25rem,1.5rem+3.5vw,5rem)] font-semibold leading-none text-tf-turmeric">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex max-w-3xl flex-col gap-fluid-sm text-tf-white/85">
            <BodyText>
              For much of the 20th century, Chicago was the candy capital of the world. At one
              point the city was home to more than a thousand candy companies, and by 1940 they
              were turning out some 556 million pounds of candy a year.
            </BodyText>
            <BodyText>
              Many of your childhood favorites, Cracker Jack, Snickers, Lemonheads, all used to be
              made here. However, over the decades, for a variety of reasons, many of these brands
              left the city.
            </BodyText>
            <BodyText>
              We are on a mission to reboot that industry and reclaim Chicago&rsquo;s role as the
              Candy Capital of the world. We make every bar right here in the city, because we
              believe there is no greater city in the world. You can do your part by buying local.
              Thanks for your help in keeping Chicago sweet.
            </BodyText>
          </div>
          {featuredPress.length > 0 && (
            <div className="flex w-full max-w-3xl flex-col items-center gap-fluid-xs rounded-[4px] bg-tf-white px-fluid-md py-fluid-sm text-tf-black">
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
      </TextureBackground>

      {/* Malört feature */}
      <section className="mx-auto grid w-full max-w-6xl items-center gap-fluid-lg px-fluid-md py-fluid-xl md:grid-cols-2">
        {image && (
          <div className="relative">
            <div className="relative aspect-square overflow-hidden rounded-[4px] border-[1.5px] border-tf-black bg-tf-juniper">
              <Image
                src={shopifyImageAtWidth(image, 1200).url}
                alt={image.altText || MALORT_IMAGE_ALT}
                fill
                sizes="(min-width: 768px) 50vw, 100vw"
                className="object-cover"
              />
            </div>
            <ChicagoMadeBadge className="absolute -right-3 -top-5 w-24 rotate-12 drop-shadow-sm sm:-right-6 sm:-top-8 sm:w-32" />
          </div>
        )}
        <div className={`flex flex-col gap-fluid-sm ${image ? "" : "md:col-span-2 items-center text-center"}`}>
          <Preheader size="sm" className="text-tf-cinnamon-strong">
            The Chicago Original
          </Preheader>
          <Headline as="h2" size="md">
            Malört Caramels
          </Headline>
          <BodyText className="text-fg/80">
            Every Chicagoan has a Malört story. These caramels are ours: soft, buttery caramel
            infused with Chicago&rsquo;s signature shot, so the bitter bite meets something sweet.
            Bring a box to the party and watch who&rsquo;s brave enough.
          </BodyText>
          <ul className="flex flex-col gap-1 font-sans text-fg/80">
            {MALORT_POINTS.map((point) => (
              <li key={point} className="flex items-start gap-2">
                <ChicagoStar className="mt-[0.3em] h-4 w-4 shrink-0 text-tf-cinnamon" />
                <span>{point}</span>
              </li>
            ))}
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
      <FlagStripe />
      <section
        id="chicago-shops"
        className="mx-auto flex w-full max-w-6xl scroll-mt-24 flex-col gap-fluid-md px-fluid-md py-fluid-xl"
      >
        <div className="flex flex-col items-center gap-fluid-xs text-center">
          <ChicagoStarRow starClassName="h-5 w-5" className="mb-fluid-xs" />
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
      <FlagStripe />
    </main>
  );
}
