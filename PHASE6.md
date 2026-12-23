# Society Cart · Account server

Use Node 22.15 or newer. From the project root on Windows, run

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run test:e2e
$env:PORT = "17860"
npm.cmd --prefix frontend start
```

Open [member access](http://127.0.0.1:17860/#app/resident). Use the exact host in the link. The API checks the browser's Origin header. The browser test needs Microsoft Edge, or set SC_BROWSER to chrome for an installed Chrome browser. It uses port 17861, disposable browser contexts and a temporary database. It doesn't submit payments or call Groq.

## First society

Create an account and choose **Create society**. The creator gets coordinator access. Invite neighbours using the code or link in **Invite**. Each account can claim one available flat per society. Use **Switch society** to open another membership. In **Coordinator**, select a member under **Merchant access**. Selecting a replacement or clearing the selection removes the previous merchant's rights. A coordinator can select themselves to run both roles.

| Permission | Resident | Coordinator | Merchant |
| --- | --- | --- | --- |
| Chat, order, see own bills and pooled demand | Yes | Yes | Yes |
| See flat-wise orders and close ordering | | Yes | Yes |
| Plan rounds, reopen, assign merchant, record collection and finish | | Yes | |
| Edit catalogue and stock, prepare and pack bags | | | Yes |

The account server uses salted scrypt password hashes and seven-day opaque cookie sessions. Sign out to revoke a session. The browser's profile identifier alone cannot authorize a request. Anyone with an invite code and an account can claim an unoccupied flat. Check the member's identity before assigning merchant access. Email ownership verification, account recovery and flat approval are still needed before public enrolment.

## Operations

- Run one Node process per database. The server serves the compiled frontend, binds to loopback and exposes GET /healthz. Put a TLS reverse proxy on the same host for external use. Set SC_ORIGIN to the exact HTTPS origin without a trailing slash and PORT to the internal port (default 8080). HTTPS origins enable Secure cookies. Preserve Origin and apply rate and request size limits at the proxy. The built-in login limit uses the socket address and is shared behind a proxy.
- Set MONGODB_URI in backend/.env before starting the account server. See [Atlas setup and optional SQLite import](DEPLOY.md). Keep credentials private and test restores on an isolated database.
- The start script loads backend/.env. Keep real credentials outside source control. Cashfree remains sandbox only. Keep the Vite dev and preview servers private. They use backend/rounds.sqlite and deliberately allow switching roles for demonstrations. Never point the account server at that data.
- The account server saves each society in MongoDB with a version check. The browser polls for changes. Measure document size, service usage and response latency before expanding beyond a pilot.
