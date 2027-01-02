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
  loop: () => get("loop"),
  company: () => get("company"),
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
  useTemplate: (id: string, body: { client?: string } = {}) => post(`templates/${encodeURIComponent(id)}/use`, body),
  publishMenu: (slug: string, items: unknown[], category?: string) =>
    post("menu/publish", { slug, items, category }),

  chat: (message: string, conversation_id = "main") => post("chat", { message, conversation_id }),
  messages: (conversation = "main") => get(`messages?conversation=${conversation}`),

  // execution layer
  sessionEvents: (id: string, after = 0) => get(`sessions/${id}/events?after=${after}`),
  sessionFile: (id: string, path: string) => get(`sessions/${id}/files/${path}`),
  runTask: (id: string, body: unknown = {}) => post(`tasks/${id}/run`, body),
  webby: (body: unknown) => post("webby", body),
  sites: () => get("sites"),
  clients: () => get("clients"),
  extract: (body: unknown) => post("extract", body),
  parseText: (text: string) => post("parse/text", { text }),
  intake: (body: unknown) => post("requirements/chat", body),
  requirement: (id: string) => get(`requirements/one?id=${id}`),
  buildAgent: (id: string) => post("build", { requirement_id: id }),
  createClient: (body: unknown) => post("clients", body),
  bookings: (date?: string, to?: string) => get(`bookings?tenant=maadi-dental${date ? `&date=${date}` : ""}${to ? `&to=${to}` : ""}`),
  setBookingStatus: (id: string, status: string) => patch(`bookings/${id}`, { status }),
  invoice: (month?: string) => get(`invoice?tenant=maadi-dental${month ? `&month=${month}` : ""}`),
  buildSite: (brief: string, template?: string, source_url?: string) => post("sites", { brief, template, source_url }),
  council: () => get("council"),
  convene: (brief: string) => post("council", { brief }),
  approveCouncil: (id: string) => post(`council/${id}/approve`, {}),

  integrations: () => get("integrations"),
  saveIntegration: (body: unknown) => post("integrations", body),
  testIntegration: (id: string) => post(`integrations/${id}/test`),
  deleteIntegration: (id: string) => req(`integrations/${id}`, { method: "DELETE" }),
  provisionNeon: (body: unknown) => post("integrations/neon/provision", body),

  crm: () => get("crm"),
  createContact: (body: unknown) => post("crm", body),
  patchContact: (id: string, body: unknown) => patch(`crm/${id}`, body),
  contactActivities: (id: string) => get(`crm/${id}/activities`),
  addActivity: (id: string, body: unknown) => post(`crm/${id}/activities`, body),
  contactToTask: (id: string, body: unknown) => post(`crm/${id}/task`, body),

  docs: (q = "") => get(`docs${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  doc: (id: string) => get(`docs/${id}`),
  createDoc: (body: unknown) => post("docs", body),
  patchDoc: (id: string, body: unknown) => patch(`docs/${id}`, body),
  deleteDoc: (id: string) => req(`docs/${id}`, { method: "DELETE" }),

  channels: () => get("channels"),
  channelPosts: (id: string) => get(`channels/${id}/posts`),
  postMessage: (id: string, body: unknown) => post(`channels/${id}/posts`, body),

  memory: () => get("memory"),
  saveMemory: (body: unknown) => post("memory", body),
};
