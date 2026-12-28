// Notion-like workspace: pages with markdown bodies, searchable, exportable.
import { json, fail, body, id, now, str, type Env } from '../http';
import { all, first, run, audit } from '../db';

type Ctx = { request: Request; env: Env; params: Record<string, string>; url: URL };

export async function listDocs({ env, url }: Ctx) {
  const q = (url.searchParams.get('q') || '').trim();
  const rows = q
    ? await all<any>(env, 'SELECT id, title, icon, tags, substr(body,1,200) excerpt, updated_at FROM os_docs WHERE title LIKE ? OR body LIKE ? ORDER BY updated_at DESC LIMIT 100', `%${q}%`, `%${q}%`)
    : await all<any>(env, 'SELECT id, title, icon, tags, substr(body,1,200) excerpt, updated_at FROM os_docs ORDER BY updated_at DESC LIMIT 100');
  return json({ docs: rows });
}

export async function getDoc({ env, params }: Ctx) {
  const row = await first<any>(env, 'SELECT * FROM os_docs WHERE id=?', params.id);
  if (!row) return fail('doc not found', 404);
  return json({ doc: row });
}

export async function createDoc({ request, env }: Ctx) {
  const b = await body<any>(request);
  const rowId = id('doc');
  await run(env, 'INSERT INTO os_docs (id, title, icon, body, tags, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
    rowId, str(b.title, 200) || 'بدون عنوان', str(b.icon, 20) || 'file', str(b.body, 200000), JSON.stringify(b.tags || []), now(), now());
  await audit(env, { action: 'doc.created', resource_type: 'doc', resource_id: rowId });
  return json({ ok: true, doc: await first<any>(env, 'SELECT * FROM os_docs WHERE id=?', rowId) }, 201);
}

export async function patchDoc({ request, env, params }: Ctx) {
  const b = await body<any>(request);
  const row = await first<any>(env, 'SELECT * FROM os_docs WHERE id=?', params.id);
  if (!row) return fail('doc not found', 404);
  await run(env, 'UPDATE os_docs SET title=?, icon=?, body=?, tags=?, updated_at=? WHERE id=?',
    b.title !== undefined ? str(b.title, 200) : row.title,
    b.icon !== undefined ? str(b.icon, 20) : row.icon,
    b.body !== undefined ? str(b.body, 200000) : row.body,
    b.tags !== undefined ? JSON.stringify(b.tags) : row.tags,
    now(), params.id);
  return json({ ok: true, doc: await first<any>(env, 'SELECT * FROM os_docs WHERE id=?', params.id) });
}

export async function deleteDoc({ env, params }: Ctx) {
  await run(env, 'DELETE FROM os_docs WHERE id=?', params.id);
  return json({ ok: true });
}
