import type { Env } from './http';

export type DispatchResult = { ok: boolean; skipped?: boolean; status?: number; detail?: string };

// Fires a repository_dispatch that .github/workflows/os-agent.yml listens for.
// Without a token the OS still records the session; the cron worker retries.
export async function dispatchAgent(env: Env, payload: Record<string, unknown>): Promise<DispatchResult> {
  const repo = env.GITHUB_REPO || '';
  const token = env.GITHUB_TOKEN || '';
  if (!repo || !token) return { ok: false, skipped: true, detail: 'GITHUB_REPO or GITHUB_TOKEN not configured' };

  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'user-agent': 'egytronic-os',
      },
      body: JSON.stringify({ event_type: 'agent-task', client_payload: payload }),
    });
    if (res.status === 204) return { ok: true, status: 204 };
    return { ok: false, status: res.status, detail: (await res.text()).slice(0, 300) };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}
