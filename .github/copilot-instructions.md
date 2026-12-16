# Bridal demo contributor context

## Design direction

The user supplied these references for concept and layout direction only:

- Collection concept: https://madilane.com/quick-ship/
- Remix editorial retail direction: Anthropologie, https://www.anthropologie.com/
- Nuxt atelier direction: Azazie, https://www.azazie.com/
- Next editorial direction: Anthropologie, https://www.anthropologie.com/

Reference names/URLs belong **only in Copilot supporting files**, not application
code, metadata, fixtures, package names, or ordinary documentation. Use original
branding, wording, layout details, and artwork. Do not copy reference assets.
The three original identities are Ivory & Form, Petal & Thread, Aisle / Archive.

## Architecture

- Remix loads the catalog in its route loader, Nuxt renders its own Vue UI
  with server-fetched data, and Next uses Pages Router `getServerSideProps`.
  All three fetch the same catalog; `packages/core` also supplies their API
  client and catalog filtering. Use `localhost` consistently for local previews
  and the admin cookie.
- The Next `/admin` page mounts `packages/ui/src/Admin.tsx` for both environments.
  The local Node API (`apps/api/src/server.ts`) and Cloudflare catalog Worker
  (`deployment/api.ts`) serve the CMS-style `/wp-json/bridal/v1` contract. Hosted
  requests go through the `/bridal/api` prefix; the studio lives at
  `/bridal/next/admin/`. Check both handlers when changing shared studio behavior.
- The APIs combine editorial content and settings (local SQLite or separate
  hosted D1) with live stock, gown descriptors and showroom assignments from
  inventory. Studio edits are visible on storefront reload without a redeploy.
  `deployment/catalog.ts` seeds an empty hosted catalog only; exporting that
  snapshot does not update an initialized hosted database.

## Contracts

- npm workspaces; Node 24 native TypeScript stripping executes the API/tests.
  Avoid TypeScript features needing runtime transformation.
- Keep all three frameworks genuine: Remix loader/SSR, independent Nuxt/Vue,
  Next Pages Router with SSR. React 18 is shared because Remix 2 requires it;
  Next 16 Pages Router supports it. Revisit architecture before a major upgrade.
- Shared types/filtering live in `packages/core`; React components and all three
  responsive themes live in `packages/ui`. Nuxt has its own Vue UI.
- Prices are integer cents. Inventory is gown-level, not per variant.
- SQLite stores content/settings/enquiries, not authoritative inventory.
- Only `apps/api/src/inventory.ts` talks to the remote inventory service.
  Load the credential externally on the server; never expose or log it.
  Use exact `bridal-demo:<id>` namespace matches, pagination, schema validation,
  explicit failures, and optimistic version checks. Never invent stock fallback.
- Provision remote records only through the explicit seed command or admin
  create action. Do not touch unrelated inventory. Catalog deletion retains
  remote inventory history.
- Gown showroom assignments join to demo companies by string `retailerId` and
  then to locations by integer `companyId`. Nearby filtering considers only
  positive-stock, located try-on samples. Google address lookup is server-side;
  no browser key or guessed coordinates.
- Enquiries are non-binding: no stock hold/decrement, payments, personal data,
  or genuine fulfilment. Cancellation never restores stock.
- Admin uses a clearly labelled local sample password, HttpOnly sessions,
  loopback binding, origin checks, and validated mutations. It is not production
  auth or a real WordPress installation. Preserve these boundaries.
- The hosted studio has a separate generated high-entropy password, Secure
  HttpOnly sessions stored as hashes in D1, rate limits, and strict origin checks.
  Never enable the local sample password on hosted endpoints. D1 holds hosted
  content, not authoritative stock; public enquiry submissions remain disabled.
- Tests must use explicit TestInventory; normal runtime always uses the remote
  adapter. Never make automated tests mutate the real inventory service.
- Do not blindly force audit "fixes" that downgrade frameworks or replace
  incompatible serialization protocols. Document remaining advisories honestly.

## Local studio purchasing

- Smart View uses the sibling `inventory-api` special-order fixtures and
  documented BridalLive POS/PO operations. See the README for local opt-in.
  Keep `/orders` and Enquiries separate from POS special orders.
- Unissued means at least one eligible line has no PO link. Selection spans
  all filtered pages, not hidden lines. Per-order creation rejects partial
  eligible sets and splits by vendor; confirmation creates and links without
  contacting vendors or changing payments or stock.
- Purchasing runs through the admin-gated server-side inventory adapter with
  synthetic data. Hosted and QA require separate authorization and contract
  verification; do not enable them as a fallback.

## Commands

Run from the project root with Node.js 24:

```sh
npm ci
npm run dev
npm test
node --test --test-name-pattern="remote stock" apps/api/src/inventory.test.ts
npm run lint
npm run typecheck
npm run build
npm run check
npx playwright install chromium
npm run test:e2e
npm run test:e2e -- -g "studio changes are shared by all storefronts"
```

`npm run check` runs the unit/integration suite, lint and type checking.
`npm run inventory:seed` provisions missing remote gown records; run it
explicitly only when the target environment needs provisioning, not for checks.

Browser tests need ports 3000/3001/3002/4100 free and Chromium's OS libraries.
They use `.data/browser-tests.sqlite` and never real inventory. Keep tests focused
on cross-framework functionality, admin/catalog propagation, concurrency,
inventory failures, and mobile layouts.

The workspace Playwright MCP server (`.github/mcp.json`) uses an isolated
headless Chromium profile. If MCP reports a missing browser, run
`npx -y @playwright/mcp@0.0.87 install-browser chrome-for-testing`.
For exploratory studio writes, use the local
`npm run test:serve -w @bridal-demo/api` instead of the API started by
`npm run dev`, which connects to live inventory.
