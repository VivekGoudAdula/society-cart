# Society Cart on Vercel and Render

## Link a store to a society

The store owner opens **Incoming rounds** and shares the displayed store code with the coordinator. The coordinator opens **Members**, enters that code and selects **Link store** before residents place orders. The store owner then opens **Incoming rounds** and selects the connected society. Society orders and fulfilment updates appear there.

Linked societies use the merchant's shared catalogue and inventory. Orders reserve stock across societies, and packing deducts it once. Store edits and stock adjustments appear in every linked society. MongoDB must support multi-document transactions, as Atlas replica sets do. Keep the store code private.

For links created before shared inventory, the application checks the old society copy against the store's catalogue. If they differ, it stops those operations and asks for reconciliation instead of silently discarding changes. Back up both records and reconcile the catalogue and stock before switching that link to shared inventory.

Deploy the same repository root to both services. Keep `vercel.json`, `api/`, `backend/`, `frontend/` and `render.yaml` together. Commit both npm lockfiles. Exclude environment files, SQLite data and screenshots.

## 1. Reserve the frontend address

Import the repository into Vercel. Use the repository root, the **Other** framework setting and Node 22.x. Leave the install, build and output settings in `vercel.json`. The first deployment gives you a stable production URL. Until step 3, account requests will show a configuration error.

## 2. Create the MongoDB Atlas Free cluster

1. In Atlas create a **Free (M0)** cluster near the Render region. Choose a separate project for pilot data if you already have other databases.
2. Under Database Access create a dedicated password user with **readWrite** on **society_cart** only. This is the application's database login. Keep your personal Atlas login private.
3. Under Connect → Drivers → Node.js, copy the `mongodb+srv://` URI. Replace placeholders with the database credentials. Percent-encode special characters in the username and password once. Keep Atlas's query options and default authentication source.
4. The API selects the database with **MONGODB_DB**, defaulting to **society_cart**. Put **MONGODB_URI** only in Render secrets and, if needed, an ignored local `backend/.env`. Never commit it, place it in Vercel or paste it into chat.

## 3. Deploy the free Render web service

Create a Render Blueprint from `render.yaml`. Select the Free plan with no disk. Set **SC_ORIGIN** to the exact Vercel production origin, for example `https://society-cart.vercel.app`. Omit trailing slashes, hash routes and paths. Set **MONGODB_URI** to the Atlas connection string. The blueprint sets SC_API_ONLY, MONGODB_DB and Node. Render supplies PORT.

Once the service exists, copy all outbound IP ranges from the Render service's **Connect → Outbound** panel to the Atlas project IP access list. Use the API service's ranges, not the frontend addresses. Avoid opening access to the entire internet. If the first startup fails while access is pending, redeploy after the entries become active. If an older Render region lacks stable outbound ranges, choose a region with listed ranges. For local testing against Atlas, add your current public IP temporarily.

If migrating an existing service, back up any SQLite data and verify the import before detaching a paid disk. Review existing Render environment variables and remove the obsolete SC_DATABASE. Configure optional secrets only in Render's Environment panel.

| Variable | Purpose |
| --- | --- |
| GROQ_API_KEY | Live multilingual matching in ordinary societies. Local matching remains available without a key. |
| CASHFREE_ENV | Set to sandbox for test payments. |
| CASHFREE_APP_ID and CASHFREE_SECRET_KEY | Cashfree sandbox credentials. Never use live credentials. |

Open `https://YOUR-SERVICE.onrender.com/healthz` and check for **ok**. A 404 on the API root is expected.

## 4. Connect Vercel

Set the Vercel **Production** environment variable **SC_API_ORIGIN** to the Render HTTPS origin, for example `https://society-cart-api.onrender.com`. Use the actual assigned address without a trailing slash. Redeploy the production frontend. The functions under `api/` forward only supported requests and relay the session cookie. The browser uses relative URLs on the frontend host. Do not expose this variable as a VITE variable or copy payment keys to Vercel.

## 5. Check the live deployment

1. Open the production address with `/#app/resident`. Register a pilot account. Start a private demo and follow [the walkthrough](DEMO.md).
2. In a regular society, invite a second account using a separate browser profile. Verify the second account cannot access coordinator tools, then assign it merchant access and verify inventory controls.
3. Refresh and sign back in. Verify membership and order persistence after a controlled restart of Render outside a live buying round. Test database restoration on an isolated service before using real customer records.
4. If the API returns 403, compare the URL in the browser with SC_ORIGIN. For 502, check the Render health path and SC_API_ORIGIN. For 503, check that Vercel was redeployed with the variable set.
5. For rollback, use compatible frontend and backend revisions that both support Atlas. Never restore an older database over new orders without reconciling them.

## Optional SQLite import

Skip this for an empty pilot. Stop the old API and back up its SQLite files. Use the authenticated `backend/accounts.sqlite` file only. Run `npm --prefix backend ci`, then `npm --prefix backend run import:sqlite` to validate and count records without writing. Set the destination in `backend/.env`. With the API offline and a fresh, empty database, run `npm --prefix backend run import:sqlite -- --commit`. The importer copies users with their existing password hashes, societies, chat, inventory, round history and payment references. Everyone signs back in. The import refuses a populated destination. It uses multiple writes, so retry an interrupted import in a fresh database. Verify totals and sign-in before retiring the old store.

## Pilot limits

Render Free sleeps after 15 minutes without traffic. Allow about a minute for startup and open the dashboard before judging. The initial session check retries automatically. A background tab pauses polling. A visible authenticated dashboard polls every three seconds. Monitor Atlas storage, traffic and Render usage. Keep the cohort small. Society data is embedded in one MongoDB document per society, so archive growing chat and history before reaching document limits. Plan separate backups. Email verification, password recovery and flat approval are outstanding. The login limiter uses the socket address and can be shared behind a proxy. Payments remain sandbox only.

See [Render Free](https://render.com/docs/free), [Render outbound addresses](https://render.com/docs/outbound-ip-addresses), [Atlas network access](https://www.mongodb.com/docs/atlas/security/ip-access-list/) and [Atlas Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/).
# Automatic bill delivery

The Render API queues an order confirmation when a resident saves an order or a public customer submits one. The confirmation shows the price at that time. The final round bill uses the locked price. Editing an order can create a new confirmation.

The merchant's **Send bill** table shows contact details and per-channel queue status. **Send all bills** queues the displayed records after confirmation. Already accepted messages are skipped. WhatsApp requires the customer's opt-in in Billing contact, the public order form, or Khata. A provider's accepted status does not guarantee delivery to the device.

Set a random, long `BILL_DISPATCH_SECRET` on both Render and Vercel. On Render set `BILL_DISPATCH_URL` to your HTTPS Vercel origin followed by `/api/dispatch` and keep `SC_ORIGIN` set to the public site origin. On Vercel set `SC_PUBLIC_ORIGIN` to the same origin. Redeploy both services.

For email, configure `SMTP_HOST`, `SMTP_PORT` (465 or 587), `SMTP_USER`, `SMTP_PASS`, and optionally `SMTP_FROM` on Vercel.

For WhatsApp, configure `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE`, and optionally `WHATSAPP_LANGUAGE` (defaults to `en`) on Vercel. Use an approved WhatsApp Business Cloud API utility template with three body parameters in order: customer name, amount in rupees, and the full bill URL. The sender and template must belong to the configured business. Meta may charge for messages. Test with an opted-in recipient and an approved sender before enabling production.
