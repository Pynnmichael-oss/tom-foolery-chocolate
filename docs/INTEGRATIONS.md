# Third-Party Integrations

Where each external service is wired in, and — for anything that needs
setup outside this codebase — what that setup is. See also `.env.example`
for the actual env vars each of these reads.

## Omnisend — on-site popup + tracking

The "Get 10% Off" signup experience is no longer custom code — it's
Omnisend's own **hosted on-site popup** ("Email & SMS branded multi-step
welcome discount" form type, as of this writing), rendered and controlled
entirely by Omnisend's tracking snippet. This codebase's only job is
loading that snippet on every page; the popup's design, copy, timing,
targeting/audience rules, and the discount itself are all configured in
the **Omnisend dashboard**, not here.

(This replaces an earlier custom `EmailSignupPopup.tsx` + `/api/subscribe`
Contacts-API integration — see git history if you need the old approach
for reference. `/api/subscribe` was deleted 2026-09-28 as genuinely dead
code, see "Deleted" below.)

### The snippet

`src/components/analytics/OmnisendSnippet.tsx`, mounted once in the root
layout (`src/app/layout.tsx`) via `next/script` with
`strategy="afterInteractive"`. Loaded by hand rather than through
Omnisend's usual Shopify theme App Embed, because this frontend is
headless — there's no theme for the app to embed into.

- Reads the brand ID from `NEXT_PUBLIC_OMNISEND_BRAND_ID` (see
  `.env.example`) instead of hardcoding it. If that env var is unset, the
  component skips loading the snippet entirely (a dev-only
  `console.warn`, no error) — **the popup and all Omnisend tracking
  silently don't run** until it's set. The rest of the site is
  unaffected either way.
- **Required on every page** — this is a root-layout mount, not a
  per-page one, so it already loads everywhere by construction. Don't
  move it into a specific page/route without replacing it with something
  equivalent; Omnisend's popup and any dashboard-side targeting rules
  (e.g. "show on 3rd pageview," "show on exit intent") depend on the
  snippet having been present on every page the visitor touched, not
  just the one it happens to trigger on.
- Loads further Omnisend assets at runtime — confirmed by hand (browser
  devtools → Network, on this component once wired up):
  `script-src` needs **`omnisnippet1.com`** (the launcher script itself,
  plus its own `monitoring.js`), and `connect-src` needs
  **`wt.omnisendlink.com`** (a `getSettings` fetch the launcher makes on
  load). No Content-Security-Policy exists in this codebase as of this
  writing, so there's nothing to allow-list today — **if a CSP is ever
  added**, both domains above need to go in, and it's worth re-checking
  the Network tab again at that point in case Omnisend's launcher has
  started pulling in anything else since.

### Route-change tracking (`$pageViewed`)

The snippet fires Omnisend's `$pageViewed` track call exactly once, on
the real page load it's injected into. This is an App Router SPA — every
navigation after that first load is client-side (no new document, the
snippet doesn't re-run) — so without extra handling, Omnisend would only
ever see a visitor's very first page for the entire session.

`src/components/analytics/OmnisendPageView.tsx` (mounted alongside the
snippet in the root layout, inside a `<Suspense>` boundary since it uses
`useSearchParams`) watches for pathname/search-param changes and re-pushes
`omnisend.push(["track", "$pageViewed"])` itself on every navigation after
the first, guarded on `window.omnisend` actually existing (it won't if
the brand ID is unset, or briefly, before the async snippet finishes
initializing).

**Verified** (both `localhost` and the live `*.vercel.app` Preview
deploy, wrapping `window.omnisend.push` to count real invocations, since
the array's own length stops being a useful signal once Omnisend's real
script takes over — see that component's own comment): exactly one push
per client-side navigation, correctly skipping the very first page load.

**Confirmed broken as of 2026-09-28, not just a local-dev caveat**: the
Preview deploy (`tom-foolery-chocolate.vercel.app`) throws an uncaught
"Failed to fetch" on every single page load — Omnisend's own settings
fetch (`wt.omnisendlink.com/REST/inShop/v1/getSettings`) CORS-rejects the
`*.vercel.app` hostname as unrecognized for this brand ID, the same way
it does `localhost`. This isn't just theoretical "might hold back
reporting" — it's a live, reproducible error on the one hostname this app
has actually been deployed to so far. **Action needed**: once the real
production domain (`NEXT_PUBLIC_SITE_URL`) is registered with this brand
ID in the Omnisend dashboard and actually serving traffic, re-check the
Network tab there — don't assume it's fixed just because the domain
changed.

### Setup checklist (Omnisend dashboard side)

Everything here is dashboard configuration, not a code change:

1. **Store settings** → confirm/find your brand ID → put it in
   `NEXT_PUBLIC_OMNISEND_BRAND_ID` (see `.env.example`, and Vercel →
   Project Settings → Environment Variables for Production + Preview).
2. Build (or confirm) the on-site popup itself — the branded multi-step
   welcome-discount form — including its design, its trigger/timing
   rules, and its audience/targeting filters.
3. **Automations** → the Welcome automation that actually sends the
   discount code needs to be **enabled and published** (a built-but-
   unpublished or paused automation silently never sends anything — the
   popup will still happily collect signups either way, so this fails
   silently from a visitor's point of view too).
4. Check that automation's trigger filter is scoped to **first-time
   subscribers only** (Omnisend's own "runs once per contact" /
   first-subscription-style filter, exact wording depends on the
   automation editor version) — not just "contact subscribed," which
   would re-fire the welcome email for someone who's already a
   subscriber and happens to re-trigger the popup's subscribe event
   again later (re-visiting, resubmitting, etc.).
5. Nothing else on the codebase side needs to change once the snippet
   (above) is loading — the popup, its targeting, and the automation are
   entirely dashboard-managed from here on.

### Newsletter footer link — custom-trigger form (optional)

The footer's "Newsletter" link (`src/components/layout/
NewsletterTriggerButton.tsx`) opens a *separate* Omnisend form on demand,
via Omnisend's documented custom-trigger API
(`omnisend.push(["openForm", formId])` —
https://support.omnisend.com/en/articles/10002471-set-up-custom-triggers-for-popup-flyout-forms),
rather than relying on the dashboard popup's own automatic trigger (time
delay, exit intent, etc.). Requires:

1. A form in the Omnisend dashboard explicitly set to **Custom Trigger**
   display mode (Behavior Settings → Display).
2. Its form ID in `NEXT_PUBLIC_OMNISEND_NEWSLETTER_FORM_ID` (see
   `.env.example`).

Without that env var set, the Newsletter link doesn't render at all
(rather than shipping a link with nothing to open) — this is optional,
not required for the dashboard popup above to keep working.

### Deleted: `/api/subscribe`

`src/app/api/subscribe/route.ts` (POST an email → subscribe an Omnisend
Contact, tagged `website-popup`) was removed 2026-09-28. It was built for
the original custom `EmailSignupPopup.tsx`, which was already deleted
when this codebase moved to Omnisend's hosted popup (above); nothing had
called this route since. If a future on-site form genuinely needs a plain
subscribe endpoint again, see git history for the old implementation
(Omnisend Contacts API, `OMNISEND_API_KEY`) rather than reinventing it.

### Superseded: "no tracking script" note

An earlier version of this doc said Omnisend's on-site tracking script
was deliberately not installed. That's no longer true — the snippet
above *is* that script, loaded on purpose specifically so the hosted
popup can run. Left this note here only so anyone who remembers the old
guidance doesn't act on it.

## Resend — contact form + gifting inquiry email

Powers both forms on the site: `/contact` (`src/app/api/contact/route.ts`)
and `/gifting` (`src/app/api/gifting/route.ts`). Both are thin fetch calls
to Resend's API (`src/lib/resend/client.ts` — no SDK dependency) and share
their validation, honeypot, rate-limiting, and to/from-address resolution
via `src/lib/forms/` (`shared.ts`, `email-config.ts`) rather than
duplicating that logic between the two routes.

### Required env vars

`RESEND_API_KEY`, plus a `_TO_EMAIL`/`_FROM_EMAIL` pair per form
(`CONTACT_TO_EMAIL`/`CONTACT_FROM_EMAIL`, `GIFTING_TO_EMAIL`/
`GIFTING_FROM_EMAIL`) — see `.env.example` for the full setup checklist
(domain verification, etc.).

**Production vs. everywhere else** (`src/lib/forms/email-config.ts`,
`resolveFormEmail`): in a genuine production deploy
(`isProductionRuntime()`, `src/lib/env.ts`), all of the above must be real
env vars — a missing one returns a friendly 503 to the visitor and logs a
loud server error, never a silent fallback to a personal inbox or the
unverified sandbox sender. Outside production (local dev, Vercel
Preview), a missing `_TO_EMAIL`/`_FROM_EMAIL` pair falls back to a
clearly-labeled dev sender/recipient so the forms still work without
secrets configured; a missing `RESEND_API_KEY` in *any* environment
returns the same "not set up yet" message it always has
(`isResendConfigured()`, checked before address resolution).

### Domain verification status

As of 2026-10-04, **done**: `tomfoolerychocolate.com`'s DNS (at
Namecheap) carries `resend._domainkey` (DKIM TXT) plus the `send` and
`rsend` CNAMEs Resend's domain verification asked for (both →
`*.forge.rmta.net`). Confirmed via `dig` against the authoritative
nameserver during the 2026-10-04 domain cutover (see "Domain & DNS" below)
— see that section for the exact record values. Both forms send from
real `@tomfoolerychocolate.com` addresses in production now, not the
shared Resend sandbox sender.

### Honeypot + rate limiting

Both forms have a hidden `website` field (a real visitor never sees or
fills it — `ContactForm.tsx`/`GiftingForm.tsx`) and an in-memory,
per-route rate limit (5 submissions per 10 minutes per IP,
`createRateLimiter` in `src/lib/forms/shared.ts`). The limiter is
module-scoped and resets on every cold start, and isn't shared across
concurrent serverless instances — a rough abuse deterrent, not a durable
limit under real load. Move to Upstash/Vercel KV (or similar shared
store) before this needs to actually hold up.

## Shopify — storefront, cart, and shop policies

Headless Storefront API integration — `src/lib/shopify/client.ts` (auth,
fetch wrapper), `src/lib/shopify/queries.ts` (every query/mutation),
`src/lib/shopify/mock-data.ts` (fallback backend, see that file's own
top comment for exactly when it's used).

### Required env vars

`NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN`, `NEXT_PUBLIC_SHOPIFY_STOREFRONT_-
PUBLIC_TOKEN` (both — `isShopifyConfigured()`), and
`SHOPIFY_STOREFRONT_PRIVATE_TOKEN` for privileged mutations
(`customerCreate`). See `.env.example`.

### Unconfigured vs. a real failure

Two different fallback rules, both keyed on `isProductionRuntime()`
(`src/lib/env.ts`):

- **Missing env vars** (`!isShopifyConfigured()`): outside production,
  falls back to `mock-data.ts` so the whole site — including checkout —
  works with zero Shopify credentials. In production, throws instead
  (`unconfiguredFallback`, `queries.ts`) rather than silently showing a
  real customer fake demo products and a non-functional cart.
- **A real API call fails** (network error, bad token, malformed
  response): outside production, also falls back to mock data
  (`handleReadFailure`). In production, rethrows — ISR already keeps
  serving the last-good static output on a revalidation failure, so this
  only actually surfaces for a genuine first-ever render with nothing to
  fall back to.

### Featured collection

`getFeaturedProducts()` reads a collection handled `featured`
(`FEATURED_COLLECTION_HANDLE`, `queries.ts`) — **this collection doesn't
exist yet** in the Shopify admin as of this writing. An empty/missing
collection isn't treated as a failure (it's a legitimate, if incomplete,
Shopify state), so the homepage rail falls back to mock products in the
meantime, in every environment including production. Create the
collection in Shopify admin to replace that fallback — no code change
needed once it exists.

### Shop policies (`getShopPolicies`)

Powers `/privacy`, `/returns`, `/shipping`, `/terms` (each fetches via
`shop { privacyPolicy refundPolicy shippingPolicy termsOfService }`).
Each page 404s on its own if its policy is empty, rather than rendering a
blank page — same "empty is legitimate, not a failure" treatment as the
featured collection above.

**Current state in the Shopify admin (checked 2026-09-28)**: only
`privacyPolicy` is filled in. `refundPolicy`, `shippingPolicy`, and
`termsOfService` are all empty, so `/returns`, `/shipping`, and `/terms`
currently 404. Fill each in under Shopify admin → Settings → Policies to
bring the corresponding route live — no code change needed.

### Announcement banner (`getActiveAnnouncement`)

Bar above the nav on `/`, `/story`, `/shop` and `/contact` only (path list:
`BANNER_PATHS` in `src/components/layout/AnnouncementBanner.tsx`). Content
comes from Shopify admin → Content → Metaobjects → **Announcement Banner**
(type `announcement_banner`, created 2026-11-15, Storefront access on):

- **Status Active/Draft** is the on/off switch.
- **Starts at / Ends at** (optional) schedule it; **Color** picks a brand
  color (default Cinnamon); **Link label / Link URL** are optional.
- Several live at once → the latest "Starts at" wins.
- Cached 5 minutes (tag `announcement`), so edits and scheduled start/end
  times take effect within ~5 minutes. Because it's fetched in the root
  layout, every page's ISR window is now 5 minutes (was 1 hour); the
  underlying product/collection fetches keep their own 1-hour cache.
- Never throws — any failure just renders no banner.

### Selling plans

`npm run check-selling-plans` (`scripts/check-selling-plans.ts`) audits
every product for Shopify's `requiresSellingPlan` flag (subscription-only
purchase) — run it after adding or editing products, so a
subscription-only product doesn't show up unexpectedly in
`ProductDetail.tsx`'s purchase-options UI.

## The Mischief Society — membership page + gift emails

`/mischief-society` sells the six-month membership (Shopify product
`chocolate-of-the-month-club`, variants "3 Bars" / "6 Bars", one
payment). Dates, prices fallback, tier names, attribute keys and Omnisend
names all live in `src/lib/mischief-society/config.ts`; next season is an
edit to that file.

**Buying.** "Just me" adds one plain line. "Gifting" adds one cart line
per recipient in a single `cartLinesAdd`, each carrying line attributes
`Gift for`, `Recipient email`, `Send gift email on` (YYYY-MM-DD), `From`
and `Gift note`. Those become line item properties on the order. Send
dates run from the sale opening to Jan 10, when memberships close. The product's own
`/shop/[handle]` page redirects to `/mischief-society` and it's kept out
of the shop grid and sitemap.

**Member pages.** Every membership has a private page at
`/mischief-society/member/<token>`. The token names the order line and is
signed (HMAC) with `MEMBER_LINK_SECRET`, falling back to `CRON_SECRET`,
so it can't be guessed or edited. There are no accounts: the link is the
key. On the page the member sees their box size and months and adds or
changes their US shipping address. Monthly bar picks (with 10%-off
add-on bars) come next. The address is saved on the Shopify order in the
metafield `mischief_society.member_<line id>` (JSON: `address`,
`addressUpdatedAt`), one per member, so you can see it in Shopify admin.

How members get their link:
- **Gift recipients:** `member_link` on the "gift delivered" event, for the
  gift email's button.
- **"For me" buyers:** the daily job sends `mischief society member link`
  (properties `first_name`, `member_link`, `bars_per_month`, `order`).
- **Everyone:** the Omnisend contact property `society_member_link`, for
  the monthly emails (`[[contact.custom_properties.society_member_link]]`).
- **Lost links:** `/mischief-society/welcome` has an "Email My Link" box
  (`/api/mischief-society/member-link`) that re-sends through the same
  `mischief society member link` event. It answers the same way whether or
  not the email has a membership, and a gift only counts once its gift date
  has passed.

Shopify only lets an app read orders from the last 60 days unless it has
the `read_all_orders` scope. Add that scope to the Dev Dashboard app
before late January, or member pages stop loading for November orders.

**Daily job** (`/api/cron/mischief-society-gifts`, 9am Chicago via
`vercel.json`: `0 15 * * *` is 15:00 UTC, which is 9am CST during the
November–December gift window and 10am once daylight time starts;
Vercel cron schedules are always UTC, code in `src/lib/mischief-society/gift-emails.ts`):

1. Reads paid, uncancelled orders from the sale window that contain the
   membership (Shopify Admin API).
2. For each gift line due today or earlier, not yet sent: upserts the
   recipient in Omnisend (tag `mischief-society-2027`, custom properties
   `society_bars`, `society_gifted_by`, `society_memberships`; no
   subscribe status is set: they're sent as "nonSubscribed" with a long-past
   timestamp, so new recipients are not opted in to marketing and existing
   subscribers keep their status), then sends custom event `mischief society gift delivered`
   to the recipient and `mischief society gift sent` to the buyer.
3. For each "for me" line: upserts the buyer with the same tag.
4. Records handled line IDs in the order metafield
   `mischief_society.gifts_sent`, so re-runs never send twice. A missed
   day catches up on the next run.

**Testing before the sale.** Add `?test` to the page URL
(`/mischief-society?test`) to open checkout regardless of the sale dates.
A black "Test mode" bar replaces the countdown. Gift dates can be any day
from today, so a test gift dated today goes out on the next 9am run. Test
orders are real orders: cancel or refund them afterwards (the job skips
cancelled orders and refunded lines), and remove the test contacts from
the `mischief-society-2027` tag in Omnisend.

**"Email me when doors open" signup.** Before 11/27 the hero and closing
section show an email form instead of the Join / Gift buttons (the picker
links to it too). Once the sale opens, and in `?test` mode, the buttons
come back. It posts to
`/api/mischief-society/notify`, which subscribes the email in Omnisend
(email channel `subscribed`, with a consent record: source, time, IP,
user agent; no welcome/discount email) and tags it by the server's clock:
`mischief-society-launch-alert`. Signups are refused once the sale is
open or over. Honeypot field and a 5-per-10-min
per-IP rate limit, same as the contact form. The form tells people
they'll also get the occasional Tom Foolery email. Without
`OMNISEND_API_KEY` it shows "Signups aren't set up yet."

Check what a run would do without sending anything:
`curl -H "Authorization: Bearer $CRON_SECRET" "https://<site>/api/cron/mischief-society-gifts?dry=1"`

### Setup checklist

1. **Shopify product:** publish it to the Headless channel before 11/27,
   set stock (or turn off inventory tracking), set it to not require
   shipping (boxes ship from the monthly imported orders), and update the
   description (still says December through May / rotating mix). Until
   it's readable by the Storefront API the page shows fallback prices and
   "Not available yet".
2. **Shopify app for the Admin API.** Shopify no longer allows new
   admin-created custom apps; create one in the Dev Dashboard (Shopify
   admin → Settings → Apps → Develop apps → Build apps in Dev Dashboard),
   give its version the `read_orders` + `write_orders` scopes,
   `read_all_orders` (member pages read orders older than 60 days) and
   protected customer data access (email, name), install it on the
   store, then copy its Client ID and Client secret →
   `SHOPIFY_ADMIN_CLIENT_ID` + `SHOPIFY_ADMIN_CLIENT_SECRET`. The job
   exchanges them for a 24-hour token (client credentials grant). An
   existing legacy app's permanent token in `SHOPIFY_ADMIN_ACCESS_TOKEN`
   also works.
3. **Omnisend:** a third automation on `mischief society member link`
   (the member-page email, with a button to `[[event.member_link]]`), and
   an "Add your shipping address" button in the gift email pointing to
   `[[event.member_link]]`.
4. **Omnisend (gift emails):** API key → `OMNISEND_API_KEY`. Build two custom-event
   automations: one on `mischief society gift delivered` (the gift email;
   properties `recipient_first_name`, `from`, `note`, `bars_per_month`)
   and one on `mischief society gift sent` (the buyer's heads-up). Gift
   recipients aren't marketing subscribers, so check the automation is
   allowed to send to non-subscribers (or treat it as transactional).
   The monthly pick-your-bars email targets the `mischief-society-2027` tag.
   For the launch alert, build a segment on the tag
   `mischief-society-launch-alert` and schedule a campaign to it for the
   morning of 11/27.
5. **Vercel:** set `CRON_SECRET` (Production). Cron jobs only run on the
   production deployment.

## Domain & DNS — tomfoolerychocolate.com

**2026-10-04: live cutover from the old Shopify theme to this app.**
`tomfoolerychocolate.com` and `www.tomfoolerychocolate.com` now point at
Vercel; Shopify keeps only `checkout.tomfoolerychocolate.com` (for cart/
checkout — this app's `cart.checkoutUrl` comes straight from the
Storefront API's `Cart` object, so it automatically uses whatever domain
Shopify is configured to issue checkout URLs from) and the underlying
`*.myshopify.com` domain. DNS is still hosted at Namecheap throughout —
nameservers were **not** delegated to Vercel; Vercel's dashboard defaults
to suggesting nameserver delegation, but the records below (added via
Vercel's "DNS Records" tab, not its "Vercel DNS" tab) keep Namecheap
authoritative, which is what every other record on this domain (email,
checkout) depends on.

### Current records (Namecheap → Advanced DNS → Host Records)

| Host | Type | Value | Purpose |
| --- | --- | --- | --- |
| `@` | A | `216.198.79.1` | Vercel apex (Production) |
| `www` | CNAME | `ff0569313a6e9c39.vercel-dns-017.com` | Vercel; 308 redirects to apex |
| `checkout` | CNAME | `shops.myshopify.com` | Shopify Primary domain — cart/checkout only |
| `send` | CNAME | `send.forge.rmta.net` | Resend domain verification |
| `rsend` | CNAME | `rsend.forge.rmta.net` | Resend domain verification |
| `resend._domainkey` | TXT | (DKIM public key) | Resend DKIM |
| `@` | TXT | `v=spf1 include:_spf.google.com ~all` | SPF — exactly one record; adding a second breaks SPF |
| `_dmarc` | TXT | `v=DMARC1; p=none; rua=mailto:garrett@tomfoolerychocolate.com` | DMARC, monitoring mode |
| `@` | MX | `1 smtp.google.com` | Google Workspace mail |

### Rollback (only if something's actually broken — ask before reverting)

Restores the pre-cutover state, Shopify theme serving the apex again:

1. Namecheap: change `@` A → `23.227.38.65`; change `www` CNAME →
   `shops.myshopify.com`.
2. Shopify → Settings → Domains: re-add `tomfoolerychocolate.com` and
   `www.tomfoolerychocolate.com`, reconnect, set the apex back to
   Primary.
3. Leave `checkout.tomfoolerychocolate.com` and all email records alone
   either way — neither one changes between the live and rolled-back
   states.

### Old-theme redirect script (Shopify `theme.liquid`)

A snippet in the old Shopify theme's `layout/theme.liquid` redirects any
remaining traffic that still lands on a Shopify-served page (crawler
cache, old bookmark, external backlink, etc. — anything that resolves
through `checkout.tomfoolerychocolate.com` or a cached `*.myshopify.com`
URL rather than the real apex) over to the matching page on this app.

**⚠️ Fragile by nature**: this lives in the Shopify theme, not this repo.
A theme update (including a Shopify-pushed Horizon/base-theme update) or
switching themes removes it silently — nothing here will catch that.
Check it's still present after any theme change.

Lives in `<head>`, inside `{%- unless request.design_mode -%} ... {%-
endunless -%}` (so it never fires while editing the theme in Shopify's
theme editor — only for real visitor traffic):

```liquid
<script>
(function () {
  var NEW = "https://tomfoolerychocolate.com";
  var p = location.pathname;
  // Never touch checkout, cart handoff, accounts, orders, or Shopify system paths
  if (/^\/(checkouts?|cart|account|orders|apps|tools|services|policies|password|challenge|\d+\/)/.test(p)) return;
  var dest = "/";
  var m;
  if ((m = p.match(/^\/products\/([^\/?#]+)/))) dest = "/shop/" + m[1];
  else if (/^\/collections\/all\/?$/.test(p)) dest = "/shop";
  else if ((m = p.match(/^\/collections\/([^\/?#]+)/))) dest = "/collections/" + m[1];
  else if (/^\/pages\/(about|our-story|story)/.test(p)) dest = "/story";
  else if (/^\/pages\/contact/.test(p)) dest = "/contact";
  else if (/^\/blogs\//.test(p)) dest = "/story";
  location.replace(NEW + dest);
})();
</script>
```

Note this is a blunt client-side safety net, not a precise mirror of
`next.config.ts` below — anything it doesn't explicitly match (including
`/pages/frequently-asked-questions`, which `next.config.ts` *does*
redirect precisely) falls through to its own `dest = "/"` default, i.e.
sends stray Shopify-side traffic home rather than 404ing there. That's
an intentional, looser fallback for a domain this app no longer controls
the full routing table on — don't try to make the two byte-for-byte
identical.

### Old-URL → new-URL redirect mapping (`next.config.ts`)

`next.config.ts`'s `redirects()` covers the old theme's URL patterns,
cross-checked against both the old theme's own sitemap (still reachable
at `checkout.tomfoolerychocolate.com/sitemap*.xml` post-cutover, since
that subdomain stays on Shopify) and the `theme.liquid` script above —
the two needed to agree on where each old pattern goes:

- `/products/:handle*` → `/shop/:handle*`
- `/collections/all` → `/shop` — a Shopify-implicit "all products"
  collection, never appears in the sitemap, 404s here otherwise.
- `/pages/contact` → `/contact`
- `/pages/frequently-asked-questions` → `/faq`
- `/pages/about`, `/pages/our-story`, `/pages/story` → `/story` —
  mirrors `theme.liquid`; none are in the current sitemap.
- `/blogs/*` → `/story` — this app has no blog section; mirrors
  `theme.liquid` sending all old blog traffic there.
- `/collections/:handle` (a real, sitemap-listed collection) needs **no
  redirect** — this app already serves that same path structure
  (`/collections/[handle]`), confirmed against every handle in the old
  sitemap (`frontpage`, `chocolate-bars`, `bon-bons`, `featured`,
  `gifts`).

**Two old URLs still have no equivalent page on this app — not
redirected, pending a content decision.** `theme.liquid` doesn't
special-case either one, so it just sends that stray traffic home:

- `/pages/data-sharing-opt-out` — CCPA/privacy-choices page. This app has
  no opt-out/do-not-sell mechanism built yet; redirecting it to `/privacy`
  would be misleading (that page doesn't offer the same opt-out action).
- `/pages/free-chocolate-for-a-year-terms-conditions` — a specific past
  promo's terms, not the same thing as this app's general `/terms`.

If any of these still get real traffic (check Search Console/analytics
for the old paths after launch), decide where each should point and add
it to `redirects()` — don't guess at the destination without checking
whether the old content needs to be preserved somewhere first.

## Store locator (`/find-us`) — Google Sheet

`/find-us` maps every retailer that has **placed a paid order in the last
90 days**, searchable by ZIP code. The code is in `src/lib/stockists/`;
the UI is `src/components/stockists/`.

### Where the data comes from

```
HubSpot companies ──(weekly scheduled task)──▶ Google Sheet "Stores" tab ──(published CSV, hourly)──▶ /find-us
     orders only                                   SOURCE OF TRUTH
```

- **The Google Sheet is the source of truth.** Sheet "Tom Foolery Store
  Locator", tab **Stores**. The site shows exactly what that tab says.
  Edit a cell (fix an address, hide a shop, add one by hand) and the map
  follows within about an hour.
- **HubSpot is only an input.** A weekly scheduled task ("Weekly store
  locator update") reads HubSpot for accounts with paid orders, adds new
  ones to the sheet, refreshes each row's *Last paid order* date, and
  looks up new shops' storefront addresses. It never overwrites a name,
  status or address a person has put in the sheet, and it doesn't write
  to HubSpot. This site never calls HubSpot at all.

### The Stores tab

| Column | Meaning |
| --- | --- |
| Store | Name as shown on the map. |
| Status | **Listed** — street address and exact pin. **Needs review** / **City only** — name and "City, ST" only, pin on the ZIP's centre. **Hidden** — not on the map. Anything else (blank, a typo) is treated as Needs review, so a mistake can hide an address but never publish one. |
| Street, City, State, ZIP | The shop a customer walks into. Street is only shown when Status is Listed. |
| Website, Instagram, Phone | Optional. |
| Last paid order | `YYYY-MM-DD`. The shop drops off the map 90 days after this (`STOCKIST_WINDOW_DAYS`). **Blank = always shown** — for a shop added by hand. |
| HubSpot ID | Ties the row to its HubSpot company; blank for hand-added shops. |
| Neighborhood | Optional. Groups Chicago shops by neighborhood on `/chicago` (e.g. *Andersonville*). Blank = guessed from the ZIP (`src/lib/stockists/chicago-neighborhoods.ts`); fill it in when the guess is wrong. |

Columns are matched by header name, so they can be re-ordered and extra
columns added. Don't rename the headers above.

**Why not use HubSpot's address?** A company's `address` in HubSpot is
the marketplace ship-to (set by TF Ops Sync, which also matches later
orders on it). For about a quarter of accounts that is the owner's home
or a sister business, not the shop — 9 of the first 38 checked. The
second tab, **Research log**, records what was on file, what was found,
and the source for each store; it holds ship-to addresses and is not
published.

### Live vs. snapshot

- **Live**: the page is ISR, re-reading the Stores tab's publish-to-web
  CSV link about hourly (`SHEET_REVALIDATE_SECONDS`) and applying the
  90-day window on every read. The link is public, not a secret, so it
  is hard-coded as `DEFAULT_SHEET_CSV_URL` in `sheet.ts`; no environment
  variable is needed (`STOCKIST_SHEET_CSV_URL` overrides it if set).
  Google's published CSV can itself lag an edit by a few minutes. If
  the tab is ever unpublished and republished Google issues a new link
  — update the constant. Only the Stores tab is published; never
  publish the whole document.
- **Fallback** — if the sheet can't be read or comes back empty: serves
  `src/data/stockists.json`, a committed snapshot. Refresh it with
  `npm run sync-stockists`, or
  `npm run sync-stockists -- --input stores.csv` with the tab downloaded
  as CSV.

### Geocoding and ZIP search — no API keys

- **Store address → pin**: US Census Bureau geocoder
  (`geocoding.geo.census.gov`; free, keyless), called server-side and
  cached per address indefinitely, so only new/changed addresses are ever
  looked up. Coordinates already in the snapshot are reused first. No
  match → the pin falls back to the ZIP's centre. So a new address typed
  into the sheet is placed automatically; nobody enters coordinates.
- **Visitor ZIP → point**: `GET /api/zip/[zip]` reads a bundled table
  (`src/data/zip-centroids.json`, ~42k ZIPs, built by `npm run
  build-zip-centroids`). No third-party call; nothing is logged.
- **"Use my location"**: the browser's own geolocation prompt; the
  coordinates stay in the page and are never sent anywhere.

### The map

MapLibre GL JS (`maplibre-gl`, pinned to the v5 line — v6 ships its web
worker as a separate file that Next's bundler doesn't resolve) over
OpenFreeMap's hosted OpenStreetMap tiles: free, no key, no account.
Switch providers with `NEXT_PUBLIC_MAP_STYLE_URL`. The attribution in the
map's corner is required by the data licence — don't hide it.

**If a CSP is ever added**: `connect-src` and `img-src` need the tile
host (`tiles.openfreemap.org` by default), plus `worker-src blob:` and
`child-src blob:` for MapLibre's worker.

## Press page (`/press`) — Google Sheet + Drive

`/press` is the press and media kit: boilerplate, fast facts, coverage,
photo and logo downloads, a press FAQ and the media contact. The code is
in `src/lib/press/` and `src/app/press/page.tsx`.

### Coverage: Google Sheet "Tom Foolery Press Coverage"

```
Google Sheet "Coverage" tab ──(published CSV, hourly)──▶ /press, llms.txt
```

- **Sheet:** "Tom Foolery Press Coverage" in Garrett's Drive. The
  **Coverage** tab is the one the site reads; the **Read Me** tab explains
  the columns and is never published.
- **Columns** (matched by header name): Status (`Live` / `Draft` /
  `Hidden`, only Live shows), Date, Outlet, Headline, URL, Type (Article,
  Gift Guide, Podcast, Video, Award), Quote, Author, Featured (`Yes` pins
  it to the top with its quote; `Lead` makes it the one large card above
  the other featured ones, with a bigger logo), Logo (optional image link
  shown on the featured card, or a path to a logo saved in `public/`, such
  as `/press/chicago-tribune.png`; blank uses the outlet site's icon via
  Google's favicon service). A row missing an outlet, headline, valid
  date or link is skipped.
- **Connecting it:** File → Share → Publish to web → **Coverage** tab →
  **Comma-separated values (.csv)** → Publish. Put that link in
  `DEFAULT_PRESS_SHEET_CSV_URL` (`src/lib/press/sheet.ts`), or set
  `PRESS_SHEET_CSV_URL` in Vercel to connect it without a code change.
- **Refresh:** the page and `llms.txt` re-read the sheet about hourly
  (`PRESS_SHEET_REVALIDATE_SECONDS`, and `revalidate` in the page, which
  must match).
- **Fallback:** with no URL set, or if the sheet can't be read or a
  required header is renamed, the page serves `src/data/press.json`.
  Refresh it with `npm run sync-press` (or `-- --input coverage.csv`).
- **Public:** the published tab is readable by anyone. Pitch notes and
  journalist contacts stay in the PR tracker, never here.

### Photos: Google Drive folder "Tom Foolery Photos"

Linked, not copied: the page's "Download Photos" button and the four
folder cards point at the Drive folder and its subfolders (Chocolate Bar
Photos, Malort Caramel Photos, Lifestyle & Brand Photos, Gifting Bands),
shared as "anyone with the link". Anything added there is available to
press at once. If the folder is re-shared or moved, update the links in
`src/lib/press/kit.ts`. Logos are served from `public/brand/` and
`public/logos/`.

### Fixed content

Boilerplate, fast facts, founder bio, press FAQ and the press email are
in `src/lib/press/kit.ts`. Only verified facts go there; the press email
stays hidden until it's set. `/contact` and `/story` each link to the
press kit for journalists.
