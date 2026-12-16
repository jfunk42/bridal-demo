# The Bridal Edit

An original, local bridal-commerce concept: three quick-ship storefronts, one
shared catalog, and a CMS-style content studio. All gown illustrations are
original SVG artwork. No third-party branding, photographs, or copy are included.

## Run locally

Requires Node.js 24 LTS and npm. Run commands from this directory:

```sh
npm ci
# Optional: cp .env.example .env
npm run inventory:seed
npm run dev
```

| Experience | Framework | Address |
| --- | --- | --- |
| Ivory & Form | Remix | http://localhost:3000 |
| Petal & Thread | Nuxt / Vue | http://localhost:3001 |
| Aisle / Archive | Next.js / React | http://localhost:3002 |
| Content studio | Next.js / React | http://localhost:3002/admin |
| Shared API | Node.js | http://localhost:4100/health |

Use `localhost`, consistently, for the previews and admin cookie. Services bind
to loopback only. The studio's sample password is **`local-demo`**. Set
`DEMO_ADMIN_PASSWORD` in `.env` before starting the API to change it.
This shared-password login is a demo convenience, not production authentication.
Stop the combined development process with Ctrl+C.

The storefronts support search across description, fabric, color and trim,
nearby stocked-sample discovery, multi-select silhouette checkboxes,
fabric/budget filters, sorting,
favorites, gown details, size/shade selection, a bag, and demo enquiries.
The studio supports published/draft gowns, content/prices/stock, creation and
deletion, shared collection settings, enquiry status, and a showroom dashboard
for addresses, Google location lookup, sample flags and gown assignments.

## Inventory and persistence

Stock comes from **https://demo.jfunk42.com/inventory_api/**. The API reads
`INVENTORY_API_TOKEN` server-side from
`~/.config/cloudflare/inventory-api.env`, or the absolute file named by
`INVENTORY_ENV_FILE`. Existing environment variables take precedence.
Never put this token in frontend configuration or commit credential files.

`npm run inventory:seed` explicitly creates missing records with exact
`vendorItemName` markers `bridal-demo:<product-id>` and leaves existing quantities
unchanged. Only this demo namespace is used; unrelated inventory is untouched.
The eight initial gowns have already been provisioned in the configured service.
New gowns created in the studio receive their own inventory record.

Each catalog request reads live quantities, description, fabric, colors, trim,
sample flags and showroom assignments directly from inventory. Gown edits write
these fields and stock together using the inventory service's optimistic version
check; a stale edit returns an error rather than overwriting another edit.
Missing mappings, authentication failures, and service
outages produce explicit errors: there is **no local stock fallback**.
The upstream service may need time to wake up; requests allow up to 60 seconds.
Reload a storefront after studio changes. Concurrent stock conflicts require
reloading the studio and reopening the gown.

The inventory service has no sales/reservation endpoint. Enquiries therefore
validate current availability but **do not hold or decrement stock**. Cancelling
an enquiry has no inventory effect. No payment, email, personal information,
actual shipment, or real order is collected/created. Stock is gown-level, shared
across sizes and colors, not per-variant inventory.

Editorial content (names, prices, artwork, sizes, publishing and collection
settings) and enquiries persist in
`.data/bridal.sqlite`; admin sessions are memory-only and reset on API restart.
`API_DATA_FILE` can select an absolute alternative SQLite file. Do not delete the
database to reset stock: remote inventory is separate. Deleting a gown removes
local catalog content but deliberately retains its remote inventory record and
existing enquiry snapshots. Back up the database separately from inventory.

### Gown discovery integration

The updated integration requires the compatible `inventory-api` application
and migration `0002_gown_discovery.sql` **before** deploying this bridal release.
No live deployment or production migration is performed by tests or builds.
`INVENTORY_API_BASE` selects the backend service (also supported by the hosted
catalog Worker); keep `INVENTORY_API_TOKEN` server-only.

Existing stock-only records need an explicit, one-time content migration:

```sh
npm run inventory:seed -- --migrate-content
```

Run this against the intended environment after backing up its editorial catalog.
It fills missing descriptors from that saved catalog, keeps existing remote
descriptors and quantities, and uses version checks. It does not invent showroom
locations or mark existing gowns as try-on samples. Without this migration,
missing remote descriptors remain empty, not stale local fallbacks.
The hosted and local catalogs remain separate for editorial content; use the
appropriate saved catalog as the migration source.

In the studio's Showrooms section, create a stable `bridal-demo:showroom-slug`
retailer identifier and enter its physical address. Use **Find location with Google**
to preview the matched address; a ZIP code alone can locate an approximate area,
but a complete physical address is still required to save a showroom.
New or changed addresses are resolved automatically when saved. There are no
coordinate-entry fields. Editing a street, city, state, postal code or country
invalidates the previous location so it cannot silently follow a changed address.
Existing saved locations remain usable without being re-geocoded on every edit.
Each showroom company
has one location. Then assign gowns to that showroom and explicitly mark genuine
**Try-on samples**. Changes are saved in inventory, not a second location database.
Only demo-namespace companies can be managed; unrelated business records are
never edited. If location creation fails after company creation, reload the
dashboard and finish the incomplete showroom; the company is retained.

Customer **Near me** is a checkbox directly above **Ready to ship only** in the
desktop and mobile filters. Checking it requests browser location. If permission
is denied, location is unavailable or the request fails, an **Address or ZIP code**
field appears inline beside the checkbox; submit its arrow button or press Enter
to search with Google. The checkbox stays selected while an address is needed or
being edited. Unchecking clears nearby filtering, hides the field and cancels
pending location results. No separate nearby panel is shown. Radius and matched
location details appear below the availability checkboxes once a location is known.
Silhouette checkboxes match any selected shape, with separate removable filter
chips; other filters still combine with those selections.
Nearby discovery uses browser location only on request, with an
**Address or ZIP code** search using Google Maps as an alternative.
The matched address is shown rather than raw coordinates. Five-digit US ZIP
codes (including ZIP+4) are country-scoped; other addresses have a US region bias
without excluding international addresses. ZIP searches use approximate area
centres, not street-level positions. Searches happen only on submit, never as
you type; customer queries/results are not persisted by this application.
It calculates straight-line distances in
kilometres, orders nearby positive-stock samples nearest first, and excludes
unlocated, unassigned, non-sample and zero-stock gowns. No travel-time service is
used. Sample stock is a candidate
for enquiry, not a guarantee of physical presence or appointment availability.
Inventory remains gown-level, with one showroom per gown record, not per-size or
multi-showroom stock allocation.

### Google address lookup configuration

Enable the **Geocoding API** and billing in your Google Cloud project. Store
`GOOGLE_MAPS_API_KEY=...` in the owner-readable external file
`~/.config/google/maps.env`, or choose an absolute file with
`GOOGLE_MAPS_ENV_FILE`. An existing environment variable takes precedence.
Restart the local API after changing the key. Restrict the key to the Geocoding
API and configure Google-side quotas/budget alerts. Use a server-compatible key
restriction, not an HTTP-referrer/browser restriction.

The public `POST /wp-json/bridal/v1/geocode` accepts only `{ "address": "..." }`
(2-500 trimmed characters). Local and hosted APIs call Google server-side with a
10-second timeout, never expose the key, return only the matched address and
coordinates, and set `Cache-Control: no-store`. Hosted requests require the
existing same-origin checks and are separately limited to 10 searches/IP/minute;
the local API has the same search limit. Missing configuration, denied requests,
quota limits, ambiguous/partial matches and no results produce explicit errors,
never guessed coordinates or a different provider. Browser location remains
available when Google is unavailable. No API key is needed for tests, which mock
the Google/network boundary and never incur lookup charges.

The studio saves the administrator's entered address, not Google's formatted
address. Google-resolved showroom coordinates are stored in the existing inventory
location fields. Under Google's standard Geocoding terms these coordinates may
only be cached for up to 30 days: refresh them with **Find location with Google**
and save, or delete them through the inventory API within that period. This demo
does not schedule automatic refresh/purge; a long-lived deployment needs that
retention automation or appropriate licensing. The six fictional fixture
locations are independent approximate reference coordinates, not Google results.
Review [Google's Geocoding policies](https://developers.google.com/maps/documentation/geocoding/policies)
and provide appropriate public terms/privacy disclosures before production use.

The optional demo fixtures provide three **fictional** showrooms near 84003 (American Fork,
Highland and Pleasant Grove) and three near 90210 (Beverly Hills, West Hollywood
and Brentwood). Names and addresses explicitly identify them as demo locations;
coordinates are approximate area reference points, not retail premises. Original
demo gowns can be assigned across these showrooms as simulated try-on samples.
There are no real stores, appointments or promises of availability.

To explicitly provision these fixtures from the current hosted editorial catalog:

```sh
npm run inventory:seed:showrooms -- --hosted
```

Omit `--hosted` to use the local editorial database. The command backs up the
selected catalog, inventory projection and existing showroom data under ignored
`.data/` before writing. It only assigns the eight original demo gowns, preserves
all quantities and existing remote descriptors, fills missing descriptions,
fabric/colors/trim, and creates or updates the six exact demo showroom identifiers.
It intentionally reassigns those gowns and marks them as simulated samples;
do not use it to configure genuine retail inventory.

`description`, `color`, `color2`, `sample` and `retailerId` retain inventory field
names. `fabric` and `trim` are documented local string extensions, not fabricated
upstream attribute IDs. This demo serializes its color choices into the existing
`color` string as comma-separated labels and also reads `color2`; saving normalizes
both into `color` and clears `color2`. Individual labels cannot contain commas.
Public catalog responses expose only storefront fields and physical showroom
details, never inventory credentials, supplier costs, internal notes or contacts.

The REST namespace `/wp-json/bridal/v1` is deliberately CMS-like. This is not a
WordPress installation, plugin, or a connection to a live WordPress site.

### Local Smart View purchasing demo

Build the sibling `inventory-api` checkout with `mvn verify`. In that checkout,
start the API on a new, separate SQLite database with synthetic special orders:

```sh
export INVENTORY_API_TOKEN="$(openssl rand -hex 32)"
SEED_DEMO_SPECIAL_ORDERS=1 SQLITE_URL=jdbc:sqlite:./inventory-purchasing-demo.db \
  java -jar target/inventory-api-1.0.0.jar
```

Use the same locally generated token in the bridal development shell, then run:

```sh
export INVENTORY_API_BASE=http://127.0.0.1:8080/inventory_api/
export BRIDAL_LOCAL_PURCHASING=1
npm run inventory:seed
npm run dev
```

Sign in at `http://localhost:3002/admin` and choose **Smart View**. The tile counts
orders with at least one eligible item not linked to a PO. The worklist can
select all matching rows across pages and create or associate POs after review.
Payment buttons are placeholders; no funds, vendor messages or stock changes
result from this workflow. Purchasing is disabled on the hosted preview and
cannot be pointed at BridalLive QA. Leave the local inventory API off public
interfaces and use only fictional data.

When running against the isolated `test:serve` API, **Smart View → Add test
special orders** builds extra sample orders with varied dates, associates and
gowns. These orders reset on API restart. In the worklist, select multiple
values in the searchable Fabric, Color, Trim, and Silhouette dropdowns.

## Checks

```sh
npm test
node --test --test-name-pattern="remote stock" apps/api/src/inventory.test.ts
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

On Linux, Chromium also needs its OS libraries; if missing, install the packages
reported by Playwright (typically `npx playwright install-deps chromium`, with
administrator approval). Browser tests start and stop all four services and use
an in-memory test inventory gateway plus `.data/browser-tests.sqlite`. They never
use or change remote inventory. Run them with ports 3000/3001/3002/4100 free.
Unit tests mock the inventory network boundary.

Production bundles can be smoke-tested locally by starting the API with
`npm run start -w @bridal-demo/api`, then running each app's `start` script.
These scripts use the same loopback ports as development. These are local demo
previews, not a deployment recipe.

## Architecture and limitations

- `apps/api`: validated REST endpoints, SQLite content, sessions, inventory adapter.
- `apps/remix`: retail storefront with server-rendered catalog.
- `apps/nuxt`: independent Vue atelier storefront with server-rendered catalog.
- `apps/next`: editorial storefront and shared content studio.
- `packages/core`: catalog types, original seed content, filtering and API client.
- `packages/ui`: shared React storefront/admin components and responsive themes.

Next uses its Pages Router with React 18 to share components with Remix 2.
Next 16 supports this combination but warns that React 18 support is deprecated.
Do not upgrade it to Next 17 without revisiting the shared React runtime.

**Local demo only:** dependency audit still reports upstream advisories,
including Remix 2's router/streaming and development-tool dependencies. The
critical archive dependency has a patched override; automatic framework
downgrades and incompatible streaming-protocol overrides are intentionally not
used to conceal remaining warnings. Run `npm audit` for the current report.
Keep services on loopback; a public deployment needs maintained dependency
versions, proper authentication/authorization, HTTPS, abuse protection, and an
actual commerce/reservation service.

## Public previews

**Verified deployment (2026-12-01):** Google-powered address/ZIP lookup is live
across all three storefronts and the showroom editor, replacing manual coordinate
entry. All storefronts now support multiple silhouette checkboxes and a
**Near me** checkbox directly above **Ready to ship only**, on desktop and mobile.
The separate nearby panel is removed; denied or unavailable browser location
reveals an address/ZIP field immediately beside **Near me**.
The Google key is stored only as a server-side catalog Worker secret;
all 32 generated browser assets were checked and contain no key. Live Google
lookups for 84003 and 90210 and a read-only admin location preview passed.
The Worker uses manual redirect handling, rejecting redirects without forwarding
the credential; `redirect: "error"` is unsupported at its compatibility date.

Inventory-backed gown discovery, descriptors and the showroom dashboard remain
deployed across all three storefronts. Six
fictional demo showrooms are provisioned near 84003 and 90210, with simulated
samples assigned and existing stock quantities unchanged. All 15 read-only live
Playwright checks passed, covering desktop/mobile browsing, descriptor search,
both nearby-discovery regions using real Google responses, hosted admin lookup,
authentication boundaries and disabled public enquiries. The isolated local
browser suite previously passed all 12 scenarios, including multi-select silhouette filters,
nearby checkbox placement/toggling, address error/cancellation handling and admin
editing/persistence without real-inventory writes. Five focused local browser
scenarios also verify the panel's removal, permission-denied/unavailable/failed
geolocation, the inline fallback across desktop/tablet/mobile, and stale-response
cancellation without real-inventory writes.
One live Remix check initially received the prior panel during deployment
propagation; its targeted rerun passed against the updated storefront.
The 26 unit/integration tests, lint, typechecks and deployment builds also passed;
the redirect correction was additionally covered by focused geocoding/API tests.

The GitHub repository includes Cloudflare Workers deployment configuration for
genuine Remix SSR, Nuxt/Nitro SSR, and Next Pages Router SSR:

| Framework | Public URL |
| --- | --- |
| Remix | https://demo.jfunk42.com/bridal/remix/ |
| Nuxt | https://demo.jfunk42.com/bridal/nuxt/ |
| Next | https://demo.jfunk42.com/bridal/next/ |

The storefronts are **read-only public previews**. Browsing, filtering,
favorites, gown details and the bag work; public enquiry submissions remain
disabled. The hosted studio is at
**https://demo.jfunk42.com/bridal/next/admin/** and requires a separately generated
high-entropy password. The local sample password does not work on the hosted
studio. All hosted content and inventory mutations require an authenticated
session and a same-origin request, including through direct Worker URLs.
Requests and login attempts are rate-limited.
The framework dependency advisories described above still apply; do not treat
this shared-password demo as a production retail or identity system.

Hosted editorial content/settings persist in the dedicated `bridal-catalog` D1
SQLite database, independently from the local `.data/bridal.sqlite` database.
Hosted studio edits appear on all three public storefronts on reload; no
redeploy is needed. The committed `deployment/catalog.ts` snapshot initializes
an empty hosted database only and never overwrites existing hosted content.
`npm run catalog:export` refreshes that initial-content snapshot from the local
published catalog, not an already initialized hosted catalog. Stock and
inventory versions always come from live, validated remote inventory reads;
neither SQLite nor the snapshot is a stock fallback. Local and hosted studios share remote gown descriptors, showroom
locations and stock, but not editorial content or enquiries.

`npm run admin:provision` creates/migrates the dedicated D1 database, initializes
content only if needed, and generates a 256-bit admin password in
`~/.config/cloudflare/bridal-admin.env` with owner-only permissions. The password
is never printed or committed. Only its SHA-256 hash is uploaded as a server-side
Worker secret; hashing is appropriate here because the generated password
already has 256 bits of random entropy. Use a password manager to save it:

```sh
cat ~/.config/cloudflare/bridal-admin.env
```

Hosted sessions use random 256-bit tokens whose hashes are stored in D1, expire
after eight hours, and use Secure, HttpOnly, SameSite=Strict cookies. Logout
revokes the server-side session. Explicit provisioning revokes existing hosted
sessions. To rotate the password, replace its value in
the external file with another cryptographically generated 32-byte base64url
value, then run `npm run admin:provision`. Never use the local sample password.

`npm run deploy` builds and publishes the four application/API Workers, then
the `/bridal/*` router. It reads Cloudflare credentials from
`~/.config/cloudflare/api.env` (`CLOUDFLARE_ACCOUNT_ID`,
`CLOUDFLARE_API_TOKEN`), and the inventory credential from the same external file
used by the local API (`INVENTORY_ENV_FILE` is respected). If provided, the Google
key is read from the same external Google configuration as the local API
(`GOOGLE_MAPS_ENV_FILE` is respected) and uploaded as `GOOGLE_MAPS_API_KEY` on
the catalog Worker. With no local Google key, deployment warns and preserves an
existing hosted secret; address lookup explicitly fails if neither is configured.
The inventory token and Google key are
uploaded only as secrets on the server-side catalog Worker, never as public
build variable. The existing inventory Worker and its domain mapping are not
modified. Deployment requires permissions to publish Workers, set Worker
secrets, manage D1 databases, and manage routes on the existing zone.
For a fresh environment, `BRIDAL_PROVISION_ADMIN=1 npm run deploy` also provisions
the database and login.

To enable hosted Smart View on the jfunk42 test site, first apply inventory
migration `0003_special_orders.sql` and deploy the updated inventory API.
Provision fictional special orders only in the exact `bridal-demo:purchasing`
scope; do not import real orders. Then deploy with
`BRIDAL_HOSTED_PURCHASING=1 npm run deploy`. Sign in to the hosted studio and open
**Smart View → Unissued Special Orders**. The hosted studio uses its separate
password. To enable **Add test special orders**, explicitly provision the
inventory API's `demo_builder_gowns.sql` fixtures in the test inventory database
and deploy with both `BRIDAL_HOSTED_PURCHASING=1` and `BRIDAL_HOSTED_ORDER_BUILDER=1`.
The builder writes only fictional orders in the demo purchasing scope. Hosted
orders persist and can be used to test PO actions; the local fake orders reset
when the test API restarts.
