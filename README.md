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

The storefronts support search, silhouette/fabric/budget filters, sorting,
favorites, gown details, size/shade selection, a bag, and demo enquiries.
The studio supports published/draft gowns, content/prices/stock, creation and
deletion, shared collection settings, and enquiry status.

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

Each catalog request reads live quantities. Stock writes use the inventory
service's optimistic version check; a stale edit returns an error rather than
overwriting another edit. Missing mappings, authentication failures, and service
outages produce explicit errors: there is **no local stock fallback**.
The upstream service may need time to wake up; requests allow up to 60 seconds.
Reload a storefront after studio changes. Concurrent stock conflicts require
reloading the studio and reopening the gown.

The inventory service has no sales/reservation endpoint. Enquiries therefore
validate current availability but **do not hold or decrement stock**. Cancelling
an enquiry has no inventory effect. No payment, email, personal information,
actual shipment, or real order is collected/created. Stock is gown-level, shared
across sizes and colors, not per-variant inventory.

Product content, collection settings, and enquiries persist in
`.data/bridal.sqlite`; admin sessions are memory-only and reset on API restart.
`API_DATA_FILE` can select an absolute alternative SQLite file. Do not delete the
database to reset stock: remote inventory is separate. Deleting a gown removes
local catalog content but deliberately retains its remote inventory record and
existing enquiry snapshots. Back up the database separately from inventory.

The REST namespace `/wp-json/bridal/v1` is deliberately CMS-like. This is not a
WordPress installation, plugin, or a connection to a live WordPress site.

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

Hosted product content/settings persist in the dedicated `bridal-catalog` D1
SQLite database, independently from the local `.data/bridal.sqlite` database.
Hosted studio edits appear on all three public storefronts on reload; no
redeploy is needed. The committed `deployment/catalog.ts` snapshot initializes
an empty hosted database only and never overwrites existing hosted content.
`npm run catalog:export` refreshes that initial-content snapshot from the local
published catalog, not an already initialized hosted catalog. Stock and
inventory versions always come from live, validated remote inventory reads;
neither SQLite nor the snapshot is a stock fallback. Local and hosted studios
share remote stock but not content or enquiries.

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
revokes the server-side session. Provisioning (also run during deployment)
revokes existing hosted sessions. To rotate the password, replace its value in
the external file with another cryptographically generated 32-byte base64url
value, then run `npm run admin:provision`. Never use the local sample password.

`npm run deploy` provisions the hosted database/login, builds and publishes the
four application/API Workers, then
the `/bridal/*` router. It reads Cloudflare credentials from
`~/.config/cloudflare/api.env` (`CLOUDFLARE_ACCOUNT_ID`,
`CLOUDFLARE_API_TOKEN`), and the inventory credential from the same external file
used by the local API (`INVENTORY_ENV_FILE` is respected). The inventory token is
uploaded only as a secret on the server-side catalog Worker, never as a public
build variable. The existing inventory Worker and its domain mapping are not
modified. Deployment requires permissions to publish Workers, set Worker
secrets, manage D1 databases, and manage routes on the existing zone.
