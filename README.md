# Society Cart

**Hosting** · Use [Vercel, Render Free and MongoDB Atlas Free](DEPLOY.md). Both local account builds and the Render API require the backend dependencies. Run `npm --prefix backend ci` and `npm --prefix frontend ci`. Set MONGODB_URI only on the API. The automated pilot starts its own local MongoDB. The Vite sample demo is separate.

**Phase 7** · [Vercel and Render deployment](DEPLOY.md) · [Three-minute competition demo](DEMO.md) · [Pilot checks](PILOT.md)

For the hosted build, run `npm --prefix frontend run build:api`, `npm --prefix frontend run build:web` and `npm --prefix frontend run test:pilot`. Run the static frontend through the Vercel functions or the standalone Node server. Vite preview is for the separate demo build only.

**Phase 6** · [Run the authenticated server and browser tests](PHASE6.md). The Vite demo below uses separate sample data and unrestricted roles.

Good neighbours. Better prices.

A React and TypeScript prototype of a society grocery round at a local kirana. The landing page and all three roles use the same pricing model. The home page illustrates a fixed sample round.

## Run locally

Use Node 22.15 or a compatible newer version. From the project root in PowerShell, run

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Open the local address Vite prints. Run `npm.cmd test` for the order tests and `npm.cmd run build` to type-check and produce the frontend in `frontend/dist`. Use `npm.cmd run preview` to preview that build.

## Resident demo

1. Open **Resident**. Enter a sample name, an unused flat such as D-301, and GREEN24 for the seeded society. Alternatively create a society with a name and kirana. The new group starts with an empty buying round.
2. Choose **Invite**. Open the link in another browser profile on this computer and join with a different flat. **Switch society** also lets you join multiple groups or return to a saved profile.
3. Send “5 kg rice, 2 kg atta” in **Group chat**. In the other session, choose **Review in Shop** on that message. Send the list for matching, resolve the product questions, select **Add to bag**, then confirm. The private list field in **Shop** also works without posting to the group.
4. Open **My order** for the bill and savings. Change quantities before the round closes, or remove all items and confirm removal. The coordinator can export lists. The merchant can mark the round packed, locking edits and updating pickup status. Reopening allows changes.
5. Run `npm.cmd test` for pricing, parsing and two-member API checks. Tests use a separate in-memory database.

## Coordinator demo

1. Choose **Society coordinator**. The first round starts with a 24-hour cutoff. Edit its name, local cutoff and collection point. Existing demo groups keep their confirmed orders.
2. Expand Basmati Rice in **Live demand**. With the original 24 bags in GREEN24, confirming six more bags from another profile unlocks ₹420 for all 30 bags. Only confirmed quantities count. The sample tiers are fixed at 10, 20 and 30 packs per product.
3. Use **New round** to prepare a draft during fulfilment. **Close & compile** freezes current prices and orders. The server also checks cutoff before processing requests. Choose **By category** for the shopping list or **By flat** for individual bills and packing. Printing and CSV export respect the flat filter.
4. Switch to **Kirana merchant** and mark the order packed. In **By flat**, confirm each collection. Undo packing is available before the first collection. A closed, unpacked round can reopen with a future cutoff.
5. After all collections, **Complete round** locks the record. Start the draft or a new round to archive the previous one. Empty rounds can be replaced directly. Select a previous round from the history menu to inspect its final lists.

## Merchant Studio

Each society starts with its own store and six example products. Use **Edit storefront** to change the shop name, introduction and display hours or pause orders. **View shop** opens the resident experience.

1. Under **Catalogue**, add a product such as Brown Sugar, 500 g, ₹42, with 12 packs on hand. Add a tier of two packs at ₹39. Residents can now find this product by name or ask for 1 kg in the grocery assistant. The total for two packs is ₹78.
2. Change product visibility to retire a listing. Keep the name, pack size and visibility of reserved goods unchanged. Custom additions use a package icon. Prices are whole rupees and up to six volume discounts can be configured per item.
3. Use **Inventory** to record signed pack changes with a reason. Confirmed orders reserve stock. The low stock threshold applies to available packs. History shows the last 200 changes.
4. Use **Fulfilment** to close ordering, prepare bags individually, export a packing CSV and confirm the batch. Packing deducts stock once. Before the first collection, undoing packing restores it. The coordinator records collections.
5. **Revenue** uses the value of collected bags as a sales proxy. Uncollected orders appear separately. Filter by round for product totals. Archived rounds retain product and rate snapshots. No actual payment or settlement is recorded.

## Cashfree sandbox

Configure CASHFREE_ENV=sandbox, CASHFREE_APP_ID and CASHFREE_SECRET_KEY in backend/.env using test credentials only. The API uses [Cashfree Hosted Web Checkout](https://www.cashfree.com/docs/payments/online/web/redirect) and verifies the order ID, INR amount and status against the [Get Order API](https://www.cashfree.com/docs/api-reference/payments/latest/orders/get-order). Only test endpoints are enabled. The checkout uses an anonymous ID and a synthetic phone number.

Confirm a resident order, close ordering, then open **Resident → My order → Test pay**. Choose Net Banking and follow the Cashfree simulator instructions. Never enter real banking details. The resident receipt, merchant fulfilment list and Revenue tab show sandbox results separately from collection. Reopening is disabled for pending or paid checkouts so the bill cannot change. Verification runs after checkout returns or when the resident chooses **Check status**. There is no webhook reconciliation, refund flow or real settlement.

## Prototype boundaries

Use sample data only. Local Vite development and preview servers mount the API from `backend/rooms.ts` using Node’s built-in SQLite module. The frontend build alone cannot serve rooms. Group membership, messages and confirmed orders persist in the ignored `backend/rounds.sqlite` file. Profiles are remembered on the device and unconfirmed drafts stay in session storage. Shared state refreshes roughly every 1.6 seconds. An invite on loopback works on the same machine only.

Each society has one active round, an optional draft and archived rounds. All members can preview all roles, including access to flat-wise orders and packing. Invite codes and remembered browser sessions are for demos. Production authentication, role permissions, payments, real store fulfilment and deployment are pending. Phase 1 browser-only data is separate. The planned FastAPI and MongoDB backend is a future phase.

## Grocery assistant

Set GROQ_API_KEY in backend/.env or the server environment. The environment takes precedence. Keep credentials out of frontend variables. The Vite server reads the file on each extraction. A local fallback handles simple lists if the key is absent or the provider is unavailable.

The assistant sends the submitted text and catalogue to Groq using openai/gpt-oss-20b with [strict structured outputs](https://console.groq.com/docs/structured-outputs). Group messages are never automatically submitted. Use only sample grocery data. Check the suggested products and quantities against your original message, since model output can be incomplete. Clarifications use product and pack selectors. Unavailable lines can be replaced or skipped. Additions to your draft still require a separate order confirmation. The server enforces stock and packing status at confirmation.

Try “2 packet atta aur 1 kg dal chahiye, butter bhi”. Confirm the proposed Toor Dal variety and skip or replace butter. The tests exercise the fallback and simulate provider responses without requiring a key.

The original illustrations live in `assets`. Run `npm.cmd run assets` from `frontend` to regenerate the WebP files. Fonts are bundled locally. The neighbourhood is an illustrated scene with layered CSS motion. The desktop walkthrough advances with scrolling on larger displays, and all steps can be selected manually. Reduced motion preferences disable animated transitions and scroll-driven steps.

## Demo accounts

Three pre-linked demo accounts (plus an optional second resident for demonstrating live multi-flat tier price drops) connect to the same demo society (**Greenview Residency (Demo)**, invite code `DEMO24`) and store (**Ramesh Kirana (Demo)**, store code `DEMOSTORE`):

| Role | Name | Email | Password | Society / Store link |
| --- | --- | --- | --- | --- |
| Merchant | Ramesh Gupta | `merchant@demo.societycart.in` | `SocietyDemo2026!` | `DEMOSTORE` (and linked `DEMO24`) |
| Coordinator | Vikram Iyer | `coordinator@demo.societycart.in` | `SocietyDemo2026!` | `DEMO24` (`COORD`) |
| Resident | Priya Nair | `resident@demo.societycart.in` | `SocietyDemo2026!` | `DEMO24` (Flat `A-101`) |
| Resident 2 *(optional tier-drop flat)* | Rani Kapoor | `resident2@demo.societycart.in` | `SocietyDemo2026!` | `DEMO24` (Flat `A-102`) |

### Loading and clearing demo data

- **From the Merchant UI (merchant-only)**: Sign in as a merchant, open **Today → Settings & demo data**, and click **Load demo data** or **Clear demo data**. Every seeded record is flagged `isDemo: true` and displayed with a **Demo** badge so demo entries never mix with real records unlabelled.
- **From the CLI**: With `MONGODB_URI` configured in `backend/.env` or your shell environment:
  - Seed accounts + demo data: `npm --prefix frontend run seed:demo` (or `npm --prefix backend run seed:demo`)
  - Clear labelled demo data: `npm --prefix frontend run clear:demo` (or `npm --prefix backend run clear:demo`)
- **Video walkthrough**: See [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) for the complete 150-second click-by-click recording guide.

## Environment variables

API keys and database credentials must live **only** in server environment variables (Render / `backend/.env`), never in client `VITE_*` variables.

### Vercel project (frontend + serverless `/api/*` proxy)

| Variable | Required | Purpose |
| --- | --- | --- |
| `SC_API_ORIGIN` | Yes (Production) | Exact HTTPS origin of the Render API service (for example `https://society-cart-api.onrender.com`, no trailing slash). Forwarded by `backend/proxy.mjs` (`api/` routes). |
| `SMTP_HOST` | For PDF email | SMTP hostname for your sending mailbox. |
| `SMTP_USER` | For PDF email | SMTP username, usually the mailbox address. |
| `SMTP_PASS` | For PDF email | Mailbox app password or SMTP credential. Keep it in server-side Vercel settings. |
| `SMTP_PORT` | Optional | Defaults to 465 with TLS. Use 587 for mandatory STARTTLS. |
| `SMTP_FROM` | Optional | Sender address approved by the mailbox provider. Defaults to `SMTP_USER`. |

Redeploy Vercel after changing these settings. The merchant opens **Send bill**, checks the contact, then selects **Email PDF** and **Confirm email**. The Vercel ledger function authenticates through the Render API and attaches a PDF made from the stored bill. The mail server can accept a message before it reaches the recipient's inbox. Without SMTP, merchants can download the file and attach it manually or use **Email link only**.

Existing accounts can add their WhatsApp number and receipt email under **Workspace**. WhatsApp opens a draft addressed to the stored Indian number. The user still taps Send. **Share PDF** opens the device share sheet and requires a recipient selection.

### Backend API service (Render / standalone Node server)

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB Atlas `mongodb+srv://...` connection string (replica set required for shared-inventory transactions). |
| `MONGODB_DB` | No | Target MongoDB database name (defaults to `society_cart_app`). |
| `SC_ORIGIN` | Yes (Render / Prod) | Exact HTTPS origin of the Vercel frontend (for example `https://your-app.vercel.app`, no trailing slash) used for origin checks and `__Host-society` secure cookies. |
| `SC_API_ONLY` | Yes on Render | Set to `1` on the API-only Render service (`render.yaml` sets this). |
| `GROQ_API_KEY` | Recommended | Groq API key (`openai/gpt-oss-20b`) for multilingual grocery matching, Khata extraction, and Daybook structured entry parsing. Deterministic local fallbacks remain active without it. |
| `SARVAM_API_KEY` | Recommended | Sarvam AI speech-to-text key (`saaras:v3`) powering `/api/voice` dictation in EN/HI/TE across Merchant & Public Store views. |
| `CASHFREE_ENV` | Optional | Set to `sandbox` for Cashfree test checkout. |
| `CASHFREE_APP_ID` | Optional | Cashfree sandbox `TEST...` client ID (test credentials only). |
| `CASHFREE_SECRET_KEY` | Optional | Cashfree sandbox client secret key. |
| `NODE_VERSION` | Optional | Set to `22.22.0` on Render (included in `render.yaml`). |
| `PORT` | Optional | HTTP port when running locally (defaults to `8080`; supplied automatically by Render). |
