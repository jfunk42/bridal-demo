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

## Commands

Run from the project root:

```sh
npm ci
npm run inventory:seed
npm run dev
npm test
node --test --test-name-pattern="remote stock" apps/api/src/inventory.test.ts
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser tests need ports 3000/3001/3002/4100 free and Chromium's OS libraries.
They use `.data/browser-tests.sqlite` and never real inventory. Keep tests focused
on cross-framework functionality, admin/catalog propagation, concurrency,
inventory failures, and mobile layouts.
