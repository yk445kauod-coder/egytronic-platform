import type { Env } from './http';

export type LlmMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export type LlmResult = { text: string; provider: string; model: string; attempts: string[] };

// Providers may return content as a string, an array of parts, or only a
// `reasoning` field. Normalise all of them to plain text.
function toText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map((part) => (typeof part === 'string' ? part : part && typeof part === 'object' ? String((part as any).text ?? '') : '')).join('');
  if (typeof value === 'object') return String((value as any).text ?? '');
  return String(value);
}

const GEMINI_MODELS = ['gemini-flash-lite-latest', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash'];

// Free slugs move; these are checked against GET /api/v1/models. `openrouter/free`
// is the router's own auto-free model and is tried first.
const FREE_OPENROUTER_MODELS = [
  'nvidia/nemotron-3.5-lightning:free',
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'z-ai/glm-5.3:free',
];

// Workers AI exposes both legacy `{response}` and OpenAI-style `{choices}` shapes
// depending on the model, so both are read below.
const WORKERS_MODELS = ['@cf/openai/gpt-oss-120b', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
const WORKERS_MODEL = WORKERS_MODELS[0];

async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fn(ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(env: Env, system: string, messages: LlmMessage[], json: boolean, signal: AbortSignal, maxTokens = 2048): Promise<string> {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new Error('no GEMINI_API_KEY');
  let lastError = 'no gemini model tried';
  for (const model of GEMINI_MODELS) {
    try {
      return await callGeminiModel(key, model, system, messages, json, signal, maxTokens);
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      // An overloaded model (503) or a spent quota (429) is a reason to try the
      // next slug, not to fail the whole chain. Only a bad key/request stops us.
      const retryable = /404|not found|no longer available|503|429|500|overloaded|high demand|unavailable/i.test(lastError);
      const fatal = /API key not valid|API_KEY_INVALID|permission denied|403/i.test(lastError);
      if (!retryable || fatal) throw e;
    }
  }
  throw new Error(lastError);
}

async function callGeminiModel(key: string, model: string, system: string, messages: LlmMessage[], json: boolean, signal: AbortSignal, maxTokens = 2048): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const res = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents,
      generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) },
    }),
  });
  if (!res.ok) throw new Error(`gemini ${res.status}: ${(await res.text()).slice(0, 180)}`);
  const data: any = await res.json();
  const text = toText(data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text));
  if (!text) throw new Error('gemini empty response');
  return text;
}

async function callOpenRouter(env: Env, system: string, messages: LlmMessage[], json: boolean, signal: AbortSignal): Promise<string> {
  const key = env.OPENROUTER_API_KEY;
  if (!key) throw new Error('no OPENROUTER_API_KEY');
  let lastError = 'no attempt';
  for (const model of FREE_OPENROUTER_MODELS) {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
        'http-referer': 'https://egytronic.pages.dev',
        'x-title': 'Egytronic OS',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: system }, ...messages],
        temperature: 0.4,
        max_tokens: 3000,
        // Free models often reason first; throughput sorting keeps latency sane.
        provider: { sort: 'throughput' },
      }),
    });
    if (!res.ok) {
      lastError = `openrouter ${model} ${res.status}: ${(await res.text()).slice(0, 160)}`;
      continue;
    }
    const data: any = await res.json();
    const msg = data?.choices?.[0]?.message || {};
    const text = toText(msg.content) || toText(msg.reasoning) || toText(msg.reasoning_content);
    if (text) return text;
    lastError = `openrouter ${model} empty (${data?.choices?.[0]?.finish_reason || 'no finish_reason'})`;
  }
  throw new Error(lastError);
}

async function callPollinations(env: Env, system: string, messages: LlmMessage[], signal: AbortSignal): Promise<string> {
  const res = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      ...(env.POLLINATIONS_API_KEY ? { authorization: `Bearer ${env.POLLINATIONS_API_KEY}` } : {}),
    },
    body: JSON.stringify({
      model: 'openai',
      messages: [{ role: 'system', content: system }, ...messages],
      temperature: 0.5,
    }),
  });
  if (!res.ok) throw new Error(`pollinations ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const data: any = await res.json();
  const text = toText(data?.choices?.[0]?.message?.content);
  if (!text) throw new Error('pollinations empty response');
  return text;
}

async function callWorkersAi(env: Env, system: string, messages: LlmMessage[]): Promise<string> {
  if (!env.AI) throw new Error('no AI binding');
  let lastError = 'workers-ai empty response';
  for (const model of WORKERS_MODELS) {
    try {
      const data: any = await env.AI.run(model, {
        messages: [{ role: 'system', content: system }, ...messages],
        max_tokens: 2048,
      });
      const text =
        toText(typeof data === 'string' ? data : data?.response) ||
        toText(data?.choices?.[0]?.message?.content) ||
        toText(data?.result?.response) ||
        toText(data?.result?.choices?.[0]?.message?.content);
      if (text) return text;
    } catch (e) {
      lastError = `${model}: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  throw new Error(lastError);
}

type Chain = { name: string; model: string; call: () => Promise<string> };

// Per-isolate circuit breaker: a provider that just failed is skipped for five
// minutes, so one dead free tier does not cost every request its timeout.
const COOLDOWN_MS = 45 * 1000;
const openUntil = new Map<string, number>();
const isOpen = (name: string) => (openUntil.get(name) || 0) > Date.now();
const markFailed = (name: string) => openUntil.set(name, Date.now() + COOLDOWN_MS);
const markOk = (name: string) => openUntil.delete(name);

// Free-tier fallback chain: Gemini -> OpenRouter (:free) -> Pollinations -> Workers AI.
export async function complete(
  env: Env,
  opts: {
    system?: string;
    messages: LlmMessage[];
    json?: boolean;
    prefer?: string;
    timeoutMs?: number;
    exact?: boolean;
    maxTokens?: number;
  },
): Promise<LlmResult> {
  const system = opts.system || '';
  const json = Boolean(opts.json);
  const chain = (env.MODEL_CHAIN || 'gemini,openrouter,pollinations,workers-ai')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const builders: Record<string, Chain> = {
    gemini: { name: 'gemini', model: 'gemini-flash-latest', call: () => withTimeout(opts.timeoutMs ?? 8000, (s) => callGemini(env, system, opts.messages, json, s, opts.maxTokens)) },
    openrouter: { name: 'openrouter', model: 'openrouter/free', call: () => withTimeout(opts.timeoutMs ?? 40000, (s) => callOpenRouter(env, system, opts.messages, json, s)) },
    pollinations: { name: 'pollinations', model: 'openai', call: () => withTimeout(opts.timeoutMs ?? 25000, (s) => callPollinations(env, system, opts.messages, s)) },
    'workers-ai': { name: 'workers-ai', model: WORKERS_MODEL, call: () => withTimeout(opts.timeoutMs ?? 20000, () => callWorkersAi(env, system, opts.messages)) },
  };

  let order = opts.prefer && builders[opts.prefer] ? [opts.prefer, ...chain.filter((c) => c !== opts.prefer)] : chain;
  if (opts.exact) order = opts.prefer ? [opts.prefer] : order.slice(0, 1);
  const attempts: string[] = [];
  for (const name of order) {
    const builder = builders[name];
    if (!builder) continue;
    if (!opts.exact && isOpen(name) && order.length > 1) {
      // Break glass: if every provider is benched, retry them anyway. A single
      // transient 503 used to bench the whole chain and the OS went silent.
      if (openUntil.size >= chain.length) openUntil.clear();
      if (openUntil.has(name)) {
        attempts.push(`${name}: skipped (cooling down)`);
        continue;
      }
      continue;
    }
    try {
      const text = await builder.call();
      markOk(name);
      return { text, provider: builder.name, model: builder.model, attempts };
    } catch (e) {
      markFailed(name);
      attempts.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new Error(`all model providers failed: ${attempts.join(' | ')}`);
}

export function extractJson<T = unknown>(text: unknown): T | null {
  const cleaned = toText(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}


// Diagnostics for the Settings screen: ping each provider once, no fallback.
export async function probe(env: Env): Promise<{ provider: string; ok: boolean; ms: number; model: string; error?: string }[]> {
  const results: { provider: string; ok: boolean; ms: number; model: string; error?: string }[] = [];
  const chain = (env.MODEL_CHAIN || 'gemini,openrouter,pollinations,workers-ai').split(',').map((s) => s.trim()).filter(Boolean);
  for (const name of chain) {
    const started = Date.now();
    try {
      const res = await complete(env, { messages: [{ role: 'user', content: 'reply with the single word: ok' }], prefer: name, exact: true, timeoutMs: 15000 });
      results.push({ provider: name, ok: true, ms: Date.now() - started, model: res.model });
    } catch (e) {
      results.push({ provider: name, ok: false, ms: Date.now() - started, model: '', error: e instanceof Error ? e.message.slice(0, 400) : String(e) });
    }
  }
  return results;
}

// Gemini reads PDFs and images natively, so a menu that only exists as a scan or
// a PDF does not need a parser: the bytes go straight in and text comes back.
export async function geminiInline(
  env: Env,
  mime: string,
  base64: string,
  prompt: string,
): Promise<{ text: string; model: string }> {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new Error('no GEMINI_API_KEY');
  const errors: string[] = [];
  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
    const body = {
      contents: [
        {
          parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: base64 } }],
        },
      ],
      generationConfig: { temperature: 0.2 },
    };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 160);
        errors.push(`${model}: ${res.status} ${detail}`);
        if (/404|not found|no longer available/i.test(detail)) continue;
        continue;
      }
      const data: any = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
      if (text.trim()) return { text, model };
      errors.push(`${model}: empty`);
    } catch (e) {
      errors.push(`${model}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new Error(`gemini inline failed: ${errors.join(' | ')}`);
}
