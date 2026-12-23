# SplitFree

SplitFree tracks shared expenses, simplifies group debts and records payments. The React client uses TypeScript, Vite, Tailwind, locally adapted shadcn/ui components with Base UI, Lucide, TanStack Router and Query. A same-origin Hono Worker uses Better Auth, Drizzle, Cloudflare D1 and Zod. Workers Static Assets serves the PWA.

## Run locally

Use Node 24 and npm. Run the following commands from the project root.

```sh
npm ci
cp .dev.vars.example .dev.vars
openssl rand -hex 32
```

Put the generated value in BETTER_AUTH_SECRET in .dev.vars. Keep that file private. Leave BETTER_AUTH_URL at http://localhost:5173 and LOCAL_EMAIL_AUTH=true for local testing.

```sh
npm run db:local
npm run dev -- --strictPort
```

Open [SplitFree locally](http://localhost:5173). Signed-out users see sample data stored in this browser. Sign in → Create a local account opens an independent D1 workspace. Demo changes stay in the demo. Use a second browser profile for a second account.

1. Create a group and open Members → Add guest. Add a saved friend or enter a name.
2. Add an expense. The description suggests a category. Select a category to override it. New expenses are paid by you and split equally across the group. Choose Edit split to change the participants or method. Existing payers are preserved, and older multi-payer expenses retain their original totals. Exact splits must match the total, percentages must total 100 and shares are whole-number weights.
3. Open Members → Invite guest to give that person their existing ledger entry. Share the link privately. The first account to claim it takes over that balance. A general Invite link admits any signed-in holder as a new member. Both expire after seven days. Only owners create links and guests.
4. Open Balances and use Record after a suggested payment happens. Settle up also accepts custom payments, including partial amounts. All group members can record expenses and payments. No funds move through this app.

## Verification

- `npm test` runs the Vitest calculation and validation suite.
- With the local server running, `node tests/local.mjs` creates two disposable local accounts and checks authorization, friends, guest claim, shared expenses, settlement visibility and sign-out. Test records stay in local D1.
- `npm run build` type-checks and creates dist/client and the Worker bundle. For an installable local preview, stop Vite and run `npm run serve -- --port 5173 --local`, then open localhost:5173. Check the manifest, service worker and icons in browser developer tools. Use Install app in a supporting browser or Safari’s Share → Add to Home Screen. Use HTTPS for other devices. The service worker caches the app shell. Account data and writes require connectivity.

## Current Cloudflare deployment

[SplitFree](https://split.priyanshuhq.com) uses the existing `splitfree` Worker and D1 database in wrangler.jsonc. The initial migration and production authentication secret are in place. For application updates, run `npm test` and `npm run deploy`. Apply any new migrations with `npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc` before deploying code that depends on them.

Register these exact redirects with the two providers.

- Google — `https://split.priyanshuhq.com/api/auth/callback/google`
- GitHub — `https://split.priyanshuhq.com/api/auth/callback/github`

In Cloudflare, open Workers & Pages → splitfree → Settings → Variables and Secrets. Add the four provider values below as secrets and deploy the change. Check [provider status](https://split.priyanshuhq.com/api/config) for google and github set to true and email set to false.

## Owner dashboard

Open `/admin` and sign in with the SplitFree account linked to the GitHub account identified by the Worker secret `ADMIN_GITHUB_ACCOUNT_ID`. Use the GitHub account's numeric ID. The API checks the linked identity on every request and denies access when the secret is unset.

The dashboard shows aggregate counts for registered accounts, signups in the last 7 and 30 days, groups, expenses that have not been deleted, and settlements.

## Social login

Create a Google OAuth web client and a GitHub OAuth app for each environment you need. Register the exact callbacks below with the provider, replacing ORIGIN with the local or deployed URL without a trailing slash.

- Google uses `ORIGIN/api/auth/callback/google` and GOOGLE_CLIENT_ID plus GOOGLE_CLIENT_SECRET. [Google setup](https://www.better-auth.com/docs/authentication/google)
- GitHub uses `ORIGIN/api/auth/callback/github` and GITHUB_CLIENT_ID plus GITHUB_CLIENT_SECRET. [GitHub setup](https://www.better-auth.com/docs/authentication/github)

For local OAuth, add the values to .dev.vars and restart Vite. Only configured providers appear. For production, store credentials as Worker secrets. Use a separate random production BETTER_AUTH_SECRET and keep it stable. Local password registration is restricted to loopback base URLs and requires explicit opt-in.

## First deployment to a different Cloudflare Free account

Use a Workers Free account and a free workers.dev hostname. Confirm the account plan before proceeding. Keep paid plans, custom domains and paid add-ons disabled. Free allowances are shared across the account. As checked on 23 December 2026, Workers Free allows 100,000 dynamic requests per day and 10 ms CPU per invocation. Static asset requests are free. D1 Free includes 5 million rows read and 100,000 rows written per day, 5 GB total storage and up to 10 databases. Exhausting quotas can interrupt service. Recheck current limits before launch. [Worker limits](https://developers.cloudflare.com/workers/platform/limits/) · [Static assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

1. Run `npx wrangler login`, then `npx wrangler d1 create splitfree`. Use the returned database ID in place of the zero UUID in wrangler.jsonc. Keep one binding named DB. If Wrangler offers to add a second binding, decline it.
2. Set the Worker name in wrangler.jsonc and determine your account’s workers.dev subdomain. Add a top-level vars property such as `"vars": { "BETTER_AUTH_URL": "https://splitfree.YOUR-SUBDOMAIN.workers.dev" }`. Use the exact origin. Omit LOCAL_EMAIL_AUTH.
3. Run `npx wrangler d1 migrations apply DB --remote` against the new database. Run `npm run deploy` to build and publish. The app will show demo mode until secrets are configured.
4. Set each secret interactively with `npx wrangler secret put BETTER_AUTH_SECRET` and repeat with each configured provider variable name above. Confirm the deployed URL matches BETTER_AUTH_URL and the OAuth callback registrations. Never put secrets in VITE_ variables, version control or public assets.
5. Verify login, invite acceptance from another account, settlement and logout on the deployed origin. Inspect Workers CPU and D1 usage after testing. [Cloudflare Vite deployment](https://developers.cloudflare.com/workers/vite-plugin/) · [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

## V1 boundaries

Each group uses one currency. Totals are separate by currency. INR is the default. Calculations use integer minor units with largest-remainder rounding and a stable member ID tie-break. Each payer or split list supports up to 50 people. Simplification greedily matches outstanding debts within a group. Friends are private saved contacts. Adding one as a guest requires a separate invitation for account access. The activity feed covers expenses and settlements. Open an expense for its breakdown or select the pencil to edit. Any group member can edit an expense. Whole-group equal splits recalculate when people join. Selected subsets stay fixed. Older percentage and share entries open as exact amounts because their original weights were not recorded. Settlements are append-only. Links have no early revocation control. The dashboard loads the full accessible ledger on refresh, so larger histories can reach Free limits. Production OAuth, real-device installation and live capacity need verification in your environment.

## License

[MIT](LICENSE). The shadcn/ui components are distributed under MIT with their original attribution.
