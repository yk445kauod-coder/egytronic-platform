import { bytesFromBase64, del, list, put, storageMode } from '../storage';
import { fail, json, str } from '../http';
import type { Ctx } from './system';

export async function status({ env }: Ctx) {
  return json({ ok: true, mode: storageMode(env), bucket: '/f/<key>', gas: Boolean((env as any).GAS_URL) });
}

export async function upload({ env, request }: Ctx) {
  const ctype = request.headers.get('content-type') || '';
  let key = '';
  let bytes: ArrayBuffer;
  let type = 'application/octet-stream';
  let name = 'file';

  if (ctype.includes('multipart/form-data')) {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return fail('مفيش ملف', 422);
    name = file.name || 'file';
    type = file.type || type;
    bytes = await file.arrayBuffer();
    key = storageKey(str((form.get('kind') as string) || 'img', str((form.get('tenant') as string) || 'shared', 40), name), str((form.get('tenant') as string) || 'shared', 40), name);
    key = `${str((form.get('kind') as string) || 'img', 20)}/${str((form.get('tenant') as string) || 'shared', 40)}/${Date.now().toString(36)}${(name.match(/\.\w+$/) || ['.bin'])[0].toLowerCase()}`;
  } else {
    const b = (await request.json().catch(() => ({}))) as any;
    const b64 = str(b.dataBase64 || '', 12_000_000);
    if (!b64) return fail('dataBase64 مطلوب', 422);
    bytes = bytesFromBase64(b64);
    type = str(b.contentType || 'application/octet-stream', 120);
    name = str(b.name || 'file', 120);
    key = str(b.key || '', 200) || `${str(b.kind || 'img', 20)}/${str(b.tenant || 'shared', 40)}/${Date.now().toString(36)}${(name.match(/\.\w+$/) || ['.bin'])[0].toLowerCase()}`;
  }

  try {
    const res = await put(env, key, bytes, type);
    return json({ ok: true, ...res }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), 413, 'upload_failed');
  }
}

export async function listFiles({ env, request }: Ctx) {
  const prefix = new URL(request.url).searchParams.get('prefix') || '';
  return json({ ok: true, mode: storageMode(env), files: await list(env, prefix) });
}

export async function remove({ env, request }: Ctx) {
  const b = (await request.json().catch(() => ({}))) as any;
  const key = str(b.key || '', 200);
  if (!key) return fail('key مطلوب', 422);
  await del(env, key);
  return json({ ok: true, key });
}
