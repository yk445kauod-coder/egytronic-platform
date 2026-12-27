// Egytronic OS cron bridge.
// Cloudflare Cron Trigger -> POST /api/cron/tick on the Pages project.
// CRON_SECRET is set with: wrangler secret put CRON_SECRET

async function tick(env) {
  const url = `${(env.OS_URL || "https://egytronic-os.pages.dev").replace(/\/$/, "")}/api/cron/tick`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "x-cron-secret": env.CRON_SECRET || "", "content-type": "application/json" },
    body: "{}",
  });
  const text = await res.text();
  return { status: res.status, body: text.slice(0, 2000) };
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      tick(env).then((r) => console.log("tick", JSON.stringify(r))).catch((e) => console.error("tick failed", e)),
    );
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/tick") {
      const result = await tick(env);
      return new Response(JSON.stringify(result), { headers: { "content-type": "application/json" } });
    }
    return new Response("egytronic-os-cron", { headers: { "content-type": "text/plain" } });
  },
};
