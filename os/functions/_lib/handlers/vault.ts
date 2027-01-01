// Integrations: the owner connects their own accounts (Neon, Supabase, Firebase,
// GitHub, Render, Cloudflare, Google) and the agents can then actually use them.
import { json, fail, body, id, now, str, HttpError, type Env } from '../http';
import { all, first, run, audit } from '../db';
import { seal, open } from '../vault';

type Ctx = { request: Request; env: Env; params: Record<string, string>; url: URL };

export const PROVIDERS: Record<string, { label: string; fields: string[]; help: string }> = {
  neon: { label: 'Neon Postgres', fields: ['api_key'], help: 'console.neon.tech → Account settings → API keys' },
  supabase: { label: 'Supabase', fields: ['url', 'service_key'], help: 'Project settings → API → service_role key' },
  firebase: { label: 'Firebase', fields: ['project_id', 'service_json'], help: 'Project settings → Service accounts → generate key' },
  github: { label: 'GitHub', fields: ['token'], help: 'github.com/settings/tokens (repo + workflow scope)' },
  render: { label: 'Render', fields: ['api_key'], help: 'dashboard.render.com → Account settings → API keys' },
  cloudflare: { label: 'Cloudflare', fields: ['account_id', 'api_token'], help: 'dash.cloudflare.com → API tokens' },
  google: { label: 'Google Cloud', fields: ['client_id', 'client_secret', 'refresh_token'], help: 'OAuth client + refresh token' },
  shopify: { label: 'Shopify', fields: ['shop', 'admin_token'], help: 'Apps → Develop apps → Admin API access token' },
};

async function masked(row: any) {
  return {
    id: row.id,
    provider: row.provider,
    label: row.label,
    status: row.status,
    last_check: row.last_check,
    meta: JSON.parse(row.meta || '{}'),
    created_at: row.created_at,
  };
}

export async function listIntegrations({ env }: Ctx) {
  const rows = await all<any>(env, 'SELECT * FROM os_integrations ORDER BY provider, label');
  return json({
    providers: Object.entries(PROVIDERS).map(([slug, p]) => ({ slug, ...p })),
    integrations: await Promise.all(rows.map(masked)),
  });
}

export async function saveIntegration({ request, env }: Ctx) {
  const b = await body<any>(request);
  const provider = str(b.provider, 40);
  if (!PROVIDERS[provider]) return fail(`unknown provider ${provider}`, 422);
  const fields: Record<string, string> = {};
  for (const f of PROVIDERS[provider].fields) {
    const v = str(b.secret?.[f], 8000);
    if (!v) return fail(`${f} is required`, 422);
    fields[f] = v;
  }
  const label = str(b.label, 60) || provider;
  const sealed = await seal(env, fields);
  const existing = await first<any>(env, 'SELECT id FROM os_integrations WHERE provider=? AND label=?', provider, label);
  if (existing) {
    await run(env, 'UPDATE os_integrations SET secret_enc=?, status=?, updated_at=? WHERE id=?', sealed, 'unverified', now(), existing.id);
  } else {
    await run(
      env,
      'INSERT INTO os_integrations (id, provider, label, secret_enc, meta, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
      id('int'), provider, label, sealed, '{}', 'unverified', now(), now(),
    );
  }
  await audit(env, { action: 'integration.saved', resource_type: 'integration', resource_id: label, detail: { provider } });
  const row = await first<any>(env, 'SELECT * FROM os_integrations WHERE provider=? AND label=?', provider, label);
  return json({ ok: true, integration: await masked(row) }, 201);
}

async function probe(provider: string, secret: Record<string, string>, meta: any): Promise<{ ok: boolean; detail: string; meta?: any }> {
  // The body is parsed whole. Slicing it to 400 chars turned every provider
  // reply into "Unterminated string in JSON at position 400", which hid the
  // real status message the provider was sending back.
  const get = async (url: string, headers: Record<string, string>) => {
    const res = await fetch(url, { headers: { ...headers, 'user-agent': 'egytronic-os' }, signal: AbortSignal.timeout(12000) });
    const text = await res.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    const message = data?.message || data?.error?.message || data?.error || text.slice(0, 200);
    return { status: res.status, text, data, message: typeof message === 'string' ? message : JSON.stringify(message).slice(0, 200) };
  };
  switch (provider) {
    case 'github': {
      const r = await get('https://api.github.com/user', { authorization: `Bearer ${secret.token}`, accept: 'application/vnd.github+json' });
      return { ok: r.status === 200, detail: r.status === 200 ? `signed in as ${r.data?.login}` : `HTTP ${r.status}: ${r.message}` };
    }
    case 'neon': {
      // Newer Neon accounts reject /projects without org_id, which read as a
      // broken key. Verify the token on users/me first, then scope by org.
      const me = await get('https://console.neon.tech/api/v2/users/me', { authorization: `Bearer ${secret.api_key}`, accept: 'application/json' });
      if (me.status !== 200) return { ok: false, detail: `HTTP ${me.status}: ${me.message}` };
      const orgs = await get('https://console.neon.tech/api/v2/organizations', { authorization: `Bearer ${secret.api_key}`, accept: 'application/json' });
      const orgId = orgs.data?.organizations?.[0]?.id;
      const r = await get(`https://console.neon.tech/api/v2/projects${orgId ? `?org_id=${encodeURIComponent(orgId)}` : ''}`, { authorization: `Bearer ${secret.api_key}`, accept: 'application/json' });
      if (r.status !== 200) return { ok: true, detail: `token ok (${me.data?.email || 'account'}), projects: HTTP ${r.status}: ${r.message}` };
      const projects = r.data?.projects || [];
      return { ok: true, detail: `${projects.length} project(s)`, meta: { projects: projects.slice(0, 10).map((p: any) => ({ id: p.id, name: p.name, region: p.region_id })) } };
    }
    case 'supabase': {
      const base = secret.url.replace(/\/$/, '');
      const r = await get(`${base}/rest/v1/`, { apikey: secret.service_key, authorization: `Bearer ${secret.service_key}` });
      return { ok: r.status < 500, detail: `HTTP ${r.status}: ${r.message}`, meta: { url: base } };
    }
    case 'render': {
      const r = await get('https://api.render.com/v1/services?limit=5', { authorization: `Bearer ${secret.api_key}`, accept: 'application/json' });
      if (r.status !== 200) return { ok: false, detail: `HTTP ${r.status}: ${r.message}` };
      const list = r.data || [];
      return { ok: true, detail: `${list.length} service(s)`, meta: { services: list.map((s: any) => s.service?.name).filter(Boolean) } };
    }
    case 'cloudflare': {
      const r = await get(`https://api.cloudflare.com/client/v4/accounts/${secret.account_id}/d1/database`, { authorization: `Bearer ${secret.api_token}` });
      if (r.status !== 200) return { ok: false, detail: `HTTP ${r.status}: ${r.message}` };
      const body = r.data || {};
      const reason = body.errors?.[0]?.message;
      return {
        ok: Boolean(body.success),
        detail: body.success ? `${(body.result || []).length} database(s)` : `HTTP ${r.status}: ${reason || r.message}`,
        meta: { account_id: secret.account_id },
      };
    }
    case 'shopify': {
      const shop = secret.shop.replace(/^https?:\/\//, '').replace(/\/$/, '');
      const r = await get(`https://${shop}/admin/api/2024-10/shop.json`, { 'x-shopify-access-token': secret.admin_token });
      return { ok: r.status === 200, detail: r.status === 200 ? 'shop reachable' : `HTTP ${r.status}`, meta: { shop } };
    }
    case 'firebase': {
      try {
        const parsed = JSON.parse(secret.service_json);
        const ok = Boolean(parsed.project_id && parsed.private_key);
        return { ok, detail: ok ? `service account for ${parsed.project_id}` : 'service_json missing project_id/private_key', meta: { project_id: parsed.project_id || secret.project_id } };
      } catch {
        return { ok: false, detail: 'service_json is not valid JSON' };
      }
    }
    case 'google': {
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: secret.client_id, client_secret: secret.client_secret,
          refresh_token: secret.refresh_token, grant_type: 'refresh_token',
        }),
        signal: AbortSignal.timeout(12000),
      });
      const text = await res.text();
      return { ok: res.status === 200, detail: res.status === 200 ? 'token refreshed' : `HTTP ${res.status} ${text.slice(0, 120)}` };
    }
    default:
      return { ok: false, detail: 'no probe for provider' };
  }
}

export async function testIntegration({ env, params }: Ctx) {
  const row = await first<any>(env, 'SELECT * FROM os_integrations WHERE id=?', params.id);
  if (!row) return fail('integration not found', 404);
  let result: { ok: boolean; detail: string; meta?: any };
  try {
    result = await probe(row.provider, await open(env, row.secret_enc), JSON.parse(row.meta || '{}'));
  } catch (e) {
    result = { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
  await run(
    env,
    'UPDATE os_integrations SET status=?, last_check=?, meta=?, updated_at=? WHERE id=?',
    result.ok ? 'connected' : 'error',
    now(),
    JSON.stringify({ ...JSON.parse(row.meta || '{}'), ...(result.meta || {}), detail: result.detail }),
    now(),
    params.id,
  );
  await audit(env, { action: result.ok ? 'integration.connected' : 'integration.failed', resource_type: 'integration', resource_id: row.provider, detail: { detail: result.detail } });
  return json({ ok: result.ok, detail: result.detail, meta: result.meta || {} });
}

export async function deleteIntegration({ env, params }: Ctx) {
  await run(env, 'DELETE FROM os_integrations WHERE id=?', params.id);
  await audit(env, { action: 'integration.deleted', resource_type: 'integration', resource_id: params.id });
  return json({ ok: true });
}

// Real provisioning: create a Neon project and hand back its connection string,
// which the builder agent can then write into a project's .env artifact.
export async function provisionNeon({ request, env }: Ctx) {
  const b = await body<any>(request).catch(() => ({} as any));
  const row = await first<any>(env, "SELECT * FROM os_integrations WHERE provider='neon' ORDER BY created_at LIMIT 1");
  if (!row) return fail('connect Neon first', 422);
  const secret = await open(env, row.secret_enc);
  const name = str(b.name, 40) || `egytronic-${Date.now().toString(36)}`;
  const res = await fetch('https://console.neon.tech/api/v2/projects', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${secret.api_key}`,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({ project: { name, pg_version: 17, region_id: str(b.region, 40) || 'aws-eu-central-1' } }),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  if (res.status !== 200 && res.status !== 201) return fail(`neon: HTTP ${res.status} ${text.slice(0, 200)}`, 502);
  const data = JSON.parse(text);
  const conn = data.connection_uris?.[0]?.connection_uri || null;
  await audit(env, { action: 'neon.provisioned', resource_type: 'integration', resource_id: row.id, detail: { project: data.project?.id } });
  return json({ ok: true, project: data.project, connection_uri: conn });
}
