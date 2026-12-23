# Society Cart pilot

## Automated rehearsal

Use Node 22.15+ and Microsoft Edge, or set SC_BROWSER to chrome. Run from the repository root with ports 17861 and 17862 free.

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run test:mongo
npm.cmd --prefix frontend run build:api
npm.cmd --prefix frontend run build:web
npm.cmd --prefix frontend run test:pilot
```

The pilot serves the hosted assets and invokes the Vercel handlers in a local HTTP server. A separate API process uses a disposable MongoDB server on loopback, downloading the binary on first use. It overrides any Atlas URI. Three isolated Edge profiles represent a coordinator, merchant and resident. Public TLS, DNS, Atlas network access and service billing need separate checks after publishing.

The test exercises account creation, invites, permissions, group chat, ordering, privacy, fulfilment, role revocation, restart, sign-out, replay rejection, login and the [competition walkthrough](DEMO.md). It drives the browser for signup, role changes, shopping, chat and clarification, then calls the same API for closing, packing and handover. It checks horizontal overflow at 390 and 1366 pixels and writes synthetic screenshots to ignored `pilot-output/`. Tests never require a bank transaction or live AI key.

For a standalone local presentation after building, set MONGODB_URI in backend/.env as described in [the deployment guide](DEPLOY.md), then run

```powershell
$env:PORT = "17860"
npm.cmd --prefix frontend start
```

Open [Society Cart](http://127.0.0.1:17860/#app/resident) and use the private demo. Stop a previous local instance before starting another with the same database.

## Supervised human trial

Use an ordinary test society with one coordinator, one merchant and three to five invited residents. Use fictitious flat details and test grocery lists. Explain that members can read group chat, staff can see flat-wise orders, and payments are simulated. Avoid collecting personal details in the feedback sheet.

| Exercise | Acceptance check |
| --- | --- |
| Join from a phone | Each participant reaches their own dashboard without assistance. Duplicate flats are rejected. |
| Shop in a preferred language | Compare the requested item and quantity with each match. Confirm an ambiguous item and correct a mistaken one. |
| Unlock a tier | Ask the merchant to set a reachable threshold before orders begin. Confirm the last pack and compare the rate on two devices. |
| Compile and pack | Compare products and flats in the exports. Count stock once, confirm pickups and check the final bill. |
| Recover | Refresh, sign out and sign back in. Confirm earlier orders and role boundaries. |

Record anonymous participant ID, device, language, completion time, corrections, assistance, blocking issues and one verbatim observation with permission. Report actual counts separately from sample data. Stop the trial for cross-account data exposure, lost orders or inconsistent totals. Resolve those issues and repeat before inviting additional households.

## Deployment sign-off

Use [the deployment checklist](DEPLOY.md). Keep pilot results, credentials and database files out of the deployment bundle. The hosted trial should remain supervised until identity verification, recovery, membership approval and a tested backup plan are in place.
