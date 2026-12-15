/**
 * Visual nods to the Chicago flag for /chicago: its six-pointed red stars
 * and light-blue stripes. The brand palette already carries both colors
 * (cinnamon for the stars, juniper for the stripes), so these stay on-brand.
 * All decorative: every mark is aria-hidden.
 */

const STAR_PATH =
  "M50 0 L63 27.5 L93.3 25 L76 50 L93.3 75 L63 72.5 L50 100 L37 72.5 L6.7 75 L24 50 L6.7 25 L37 27.5 Z";

/** One six-pointed Chicago star. Size with className, tint with text color. */
export function ChicagoStar({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <path d={STAR_PATH} fill="currentColor" />
    </svg>
  );
}

/** The flag's row of four stars. */
export function ChicagoStarRow({
  className = "",
  starClassName = "h-6 w-6",
}: {
  className?: string;
  starClassName?: string;
}) {
  return (
    <div aria-hidden="true" className={`flex items-center justify-center gap-3 ${className}`}>
      {[0, 1, 2, 3].map((i) => (
        <ChicagoStar key={i} className={`text-tf-cinnamon ${starClassName}`} />
      ))}
    </div>
  );
}

/** A light-blue flag stripe. */
export function FlagStripe({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`h-3 w-full bg-tf-juniper sm:h-4 ${className}`} />;
}

const TICKER_ITEMS = [
  "Chicago Made",
  "Candy Capital of the World",
  "Malört Caramels",
  "Small Batch",
  "West Side",
  "Andersonville to Pilsen",
  "Buy Local",
];

/**
 * A light-blue flag stripe that scrolls. Pure CSS (the `marquee` keyframe
 * in tailwind.config.ts); frozen under reduced motion.
 */
export function ChicagoTicker({ className = "" }: { className?: string }) {
  const run = (
    <>
      {TICKER_ITEMS.map((item) => (
        <span key={item} className="flex items-center gap-fluid-sm px-fluid-sm">
          <span>{item}</span>
          <ChicagoStar className="h-3.5 w-3.5 text-tf-cinnamon" />
        </span>
      ))}
    </>
  );
  return (
    <div
      aria-hidden="true"
      className={`overflow-hidden whitespace-nowrap bg-tf-juniper py-fluid-xs text-tf-black ${className}`}
    >
      <div className="flex w-max animate-marquee font-sans text-[length:var(--fs-preheader)] font-black uppercase tracking-[0.075em] motion-reduce:animate-none">
        <div className="flex">{run}</div>
        <div className="flex">{run}</div>
      </div>
    </div>
  );
}

/**
 * A round "Chicago Made" stamp: the words run around a star.
 * `id` keeps the text path unique if the badge appears twice on a page.
 */
export function ChicagoMadeBadge({
  className = "",
  id = "chicago-made-badge",
}: {
  className?: string;
  id?: string;
}) {
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true" className={className}>
      <defs>
        <path id={id} d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0" />
      </defs>
      <circle cx="100" cy="100" r="98" fill="var(--tf-turmeric)" />
      <circle cx="100" cy="100" r="90" fill="none" stroke="var(--tf-black)" strokeWidth="2" />
      <circle cx="100" cy="100" r="56" fill="none" stroke="var(--tf-black)" strokeWidth="2" />
      {/* textLength fits the words to the circle exactly (2π × 74 ≈ 465). */}
      <text
        fill="var(--tf-black)"
        fontSize="22"
        fontWeight="900"
        style={{ fontFamily: "var(--font-sans), sans-serif" }}
      >
        <textPath href={`#${id}`} startOffset="0" textLength="458" lengthAdjust="spacing">
          CHICAGO MADE ★ WEST SIDE ★
        </textPath>
      </text>
      <g transform="translate(66 66) scale(0.68)">
        <path d={STAR_PATH} fill="var(--tf-cinnamon)" />
      </g>
    </svg>
  );
}
