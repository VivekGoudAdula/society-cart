// Vercel is the browser's only origin. Forward only the app cookie and known routes.
export default async function gateway(req, res, billing) {
  res.setHeader("Cache-Control", "private, no-store");
  const fail = (status, error) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error }));
  };
  const target = process.env.SC_API_ORIGIN || "";
  const local =
    process.env.VERCEL !== "1" && /^http:\/\/127\.0\.0\.1:\d+$/.test(target);
  if (!local && !/^https:\/\/[a-z0-9.-]+$/.test(target))
    return fail(503, "Configure SC_API_ORIGIN on Vercel.");
  const path = req.url.split("?")[0];
  if (!/^\/api\/(ledger|voice|public|room|auth\/(login|register|logout|session|contact))$/.test(path))
    return fail(404, "Unknown endpoint.");
  const origin = req.headers.origin;
  if (
    req.method !== "POST" ||
    !origin ||
    origin !== (local ? "http://" : "https://") + req.headers.host ||
    req.headers["content-type"] !== "application/json"
  )
    return fail(403, "Use the configured Society Cart address.");
  const body = JSON.stringify(req.body);
  if (!body || body.length >= (path === '/api/voice' ? 1500000 : ['/api/public','/api/ledger'].includes(path) ? 12000 : 5000)) return fail(400, "Invalid request size.");
  const email = path === '/api/ledger' && req.body.action === 'emailBill'
  if (email && !billing?.enabled) return fail(503, 'Email delivery is not configured.')
  const cookie =
    (req.headers.cookie || "")
      .split(/;\s*/)
      .find((v) => v.startsWith(local ? "sc_local=" : "__Host-society=")) || "";
  try {
    const upstream = await fetch(target + path, {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json", ...(typeof req.headers['x-forwarded-for']==='string'?{'x-forwarded-for':req.headers['x-forwarded-for']}:{}) },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(23000),
    });
    let data = await upstream.json();
    if (upstream.ok && path === '/api/ledger') {
      if (req.body.action === 'issueBill') data.emailReady = !!billing?.enabled
      if (email) {
        try {
          await billing.send(data)
          data = {sent:true}
        } catch {
          return fail(502, 'Could not confirm email delivery.')
        }
      }
    }
    const session = upstream.headers.get("set-cookie");
    if (session) res.setHeader("Set-Cookie", session);
    res.writeHead(upstream.status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  } catch {
    fail(502, "Unable to reach the society server. Please retry shortly.");
  }
}
