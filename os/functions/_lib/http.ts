export type Env = {
  DB: D1Database;
  AI?: { run: (model: string, input: unknown) => Promise<unknown> };
  OS_KEY?: string;
  CRON_SECRET?: string;
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  POLLINATIONS_API_KEY?: string;
  MODEL_CHAIN?: string;
};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization,x-os-key,x-cron-secret',
  'access-control-max-age': '86400',
};

export function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS, ...extra },
  });
}

export function fail(message: string, status = 400, code = 'error') {
  return json({ error: message, code }, status);
}

export function preflight() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function body<T = Record<string, unknown>>(request: Request): Promise<T> {
  const text = await request.text();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError('invalid JSON body', 400);
  }
}

export class HttpError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function id(prefix = ''): string {
  const uuid = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  return prefix ? `${prefix}_${uuid}` : uuid;
}

export function token(): string {
  return crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 8);
}

export function now(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export function safeJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function str(value: unknown, max = 8000): string {
  return String(value ?? '').slice(0, max);
}

export function int(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function bool(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}
