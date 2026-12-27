import { json, fail, preflight, HttpError, type Env } from '../_lib/http';
import { authorised, cronAuthorised } from '../_lib/auth';
import { sessionByRunToken } from '../_lib/db';
import * as system from '../_lib/handlers/system';
import * as agents from '../_lib/handlers/agents';
import * as work from '../_lib/handlers/work';
import * as chat from '../_lib/handlers/chat';
import * as catalog from '../_lib/handlers/catalog';
import * as site from '../_lib/handlers/site';

type Ctx = { request: Request; env: Env; params: Record<string, string>; url: URL };
type Handler = (ctx: Ctx) => Promise<Response>;

const routes: [string, string, Handler][] = [
  ['GET', 'health', system.health],
  ['GET', 'site', site.site],
  ['GET', 'state', system.state],
  ['GET', 'models', system.models],
  ['GET', 'config', system.config],
  ['GET', 'audit', system.auditList],
  ['POST', 'dispatch', system.dispatch],
  ['POST', 'cron/tick', system.tick],

  ['GET', 'agents', agents.listAgents],
  ['POST', 'agents', agents.createAgent],
  ['GET', 'agents/:slug', agents.getAgent],
  ['PATCH', 'agents/:slug', agents.patchAgent],
  ['GET', 'skills', agents.listSkills],
  ['POST', 'skills', agents.createSkill],
  ['GET', 'connectors', agents.listConnectors],
  ['POST', 'connectors', agents.createConnector],

  ['GET', 'tasks', work.listTasks],
  ['POST', 'tasks', work.createTaskRoute],
  ['POST', 'task', work.createTaskRoute],
  ['GET', 'tasks/:id', work.getTask],
  ['PATCH', 'tasks/:id', work.patchTask],

  ['GET', 'sessions', work.listSessions],
  ['GET', 'sessions/:id', work.getSession],

  ['GET', 'outcomes', work.listOutcomes],
  ['POST', 'outcomes', work.createOutcome],
  ['PATCH', 'outcomes/:id', work.patchOutcome],

  ['GET', 'approvals', work.listApprovals],
  ['POST', 'approvals', work.createApproval],
  ['PATCH', 'approvals/:id', work.decideApproval],

  ['GET', 'swarms', work.listSwarms],
  ['POST', 'swarms', work.createSwarm],

  ['GET', 'triggers', work.listTriggers],
  ['POST', 'triggers', work.createTrigger],
  ['PATCH', 'triggers/:slug', work.patchTrigger],
  ['POST', 'triggers/:slug/run', work.runTrigger],

  ['GET', 'templates', catalog.listTemplates],
  ['GET', 'products', catalog.listProducts],
  ['POST', 'publish', catalog.publish],
  ['GET', 'memory', catalog.listMemory],
  ['POST', 'memory', catalog.saveMemory],

  ['POST', 'chat', chat.chat],
  ['POST', 'llm', chat.llm],
  ['GET', 'messages', chat.messages],
  ['POST', 'callback', chat.callback],
];

function match(pattern: string, segments: string[]): Record<string, string> | null {
  const parts = pattern.split('/');
  if (parts.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(segments[i]);
    else if (part !== segments[i]) return null;
  }
  return params;
}

export const onRequest = async (context: any): Promise<Response> => {
  const { request, env } = context;
  if (request.method === 'OPTIONS') return preflight();

  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
  const segments = path ? path.split('/') : [];

  for (const [method, pattern, handler] of routes) {
    if (method !== request.method) continue;
    const params = match(pattern, segments);
    if (!params) continue;

    const isCron = pattern === 'cron/tick';
    const isOpen = pattern === 'health';
    let runSession: { id: string } | null = null;

    if (!isOpen && !(isCron ? cronAuthorised(request, env) || authorised(request, env) : authorised(request, env))) {
      // /llm and /callback also accept the per-session run token that the
      // dispatch payload carries, so Actions needs no repository secrets.
      const runToken = (request.headers.get('x-run-token') || '').trim();
      if ((pattern === 'llm' || pattern === 'callback') && runToken) {
        runSession = await sessionByRunToken(env, runToken);
      }
      if (!runSession) return fail('unauthorised', 401, 'unauthorised');
    }

    try {
      return await handler({ request, env, params, url, runSession });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      const message = e instanceof Error ? e.message : String(e);
      return json({ error: message, code: status === 500 ? 'internal' : 'error' }, status);
    }
  }

  return fail(`no route for ${request.method} /api/${path}`, 404, 'not_found');
};
