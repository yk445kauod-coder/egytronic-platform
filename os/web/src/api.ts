const KEY_STORE = "egytronic.os.key";

export function getKey(): string {
  return localStorage.getItem(KEY_STORE) || "";
}
export function setKey(key: string) {
  localStorage.setItem(KEY_STORE, key.trim());
}
export function clearKey() {
  localStorage.removeItem(KEY_STORE);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function req<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const key = getKey();
  const res = await fetch(`/api/${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(key ? { authorization: `Bearer ${key}` } : {}),
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text };
  }
  if (!res.ok) throw new ApiError(data?.error || `HTTP ${res.status}`, res.status);
  return data as T;
}

const get = <T = any>(path: string) => req<T>(path);
const post = <T = any>(path: string, body?: unknown) => req<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });
const patch = <T = any>(path: string, body?: unknown) => req<T>(path, { method: "PATCH", body: JSON.stringify(body ?? {}) });

export const api = {
  health: () => get("health"),
  state: () => get("state"),
  site: () => get("site"),
  models: () => get("models"),
  config: () => get("config"),
  audit: (limit = 150) => get(`audit?limit=${limit}`),

  agents: () => get("agents"),
  agent: (slug: string) => get(`agents/${slug}`),
  updateAgent: (slug: string, body: unknown) => patch(`agents/${slug}`, body),

  tasks: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return get(`tasks${qs ? `?${qs}` : ""}`);
  },
  createTask: (body: unknown) => post("task", body),
  updateTask: (id: string, body: unknown) => patch(`tasks/${id}`, body),
  dispatch: (task_id: string) => post("dispatch", { task_id }),

  sessions: () => get("sessions?limit=120"),
  session: (id: string) => get(`sessions/${id}`),

  outcomes: () => get("outcomes"),
  createOutcome: (body: unknown) => post("outcomes", body),
  updateOutcome: (id: string, body: unknown) => patch(`outcomes/${id}`, body),

  approvals: (status = "all") => get(`approvals?status=${status}`),
  createApproval: (body: unknown) => post("approvals", body),
  decide: (id: string, decision: "approved" | "rejected", note = "") => patch(`approvals/${id}`, { decision, note }),

  skills: () => get("skills"),
  createSkill: (body: unknown) => post("skills", body),
  connectors: () => get("connectors"),
  createConnector: (body: unknown) => post("connectors", body),
  triggers: () => get("triggers"),
  createTrigger: (body: unknown) => post("triggers", body),
  patchTrigger: (slug: string, body: unknown) => patch(`triggers/${slug}`, body),
  runTrigger: (slug: string) => post(`triggers/${slug}/run`),

  swarms: () => get("swarms"),
  createSwarm: (body: unknown) => post("swarms", body),

  templates: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return get(`templates${qs ? `?${qs}` : ""}`);
  },
  products: (q = "") => get(`products${q ? `?q=${encodeURIComponent(q)}` : ""}`),

  chat: (message: string, conversation_id = "main") => post("chat", { message, conversation_id }),
  messages: (conversation = "main") => get(`messages?conversation=${conversation}`),

  memory: () => get("memory"),
  saveMemory: (body: unknown) => post("memory", body),
};
