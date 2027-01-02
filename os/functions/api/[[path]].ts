import { json, fail, preflight, HttpError, type Env } from '../_lib/http';
import { authorised, cronAuthorised } from '../_lib/auth';
import { sessionByRunToken } from '../_lib/db';
import * as system from '../_lib/handlers/system';
import * as agents from '../_lib/handlers/agents';
import * as work from '../_lib/handlers/work';
import * as council from '../_lib/handlers/council';
import * as sites from '../_lib/handlers/sites';
import * as bookings from '../_lib/handlers/bookings';
import * as clients from '../_lib/handlers/clients';
import * as extract from '../_lib/handlers/extract';
import * as requirements from '../_lib/handlers/requirements';
import * as builder from '../_lib/handlers/builder';
import * as parsetext from '../_lib/handlers/parsetext';
import * as storage from '../_lib/handlers/storage';
import * as chat from '../_lib/handlers/chat';
import * as catalog from '../_lib/handlers/catalog';
import * as site from '../_lib/handlers/site';
import * as runtime from '../_lib/handlers/runtime';
import * as vault from '../_lib/handlers/vault';
import * as crm from '../_lib/handlers/crm';
import * as docs from '../_lib/handlers/docs';
import * as channels from '../_lib/handlers/channels';
import * as push from '../_lib/handlers/push';

// `runSession` arrives on the run-token routes only; every handler receives it
// in the same shape so one signature covers them all.
type Ctx = { request: Request; env: Env; params: Record<string, string>; url: URL; runSession?: { id: string } | null };
type Handler = (ctx: Ctx) => Promise<Response>;

const routes: [string, string, Handler][] = [
  ['GET', 'health', system.health],
  ['GET', 'site', site.site],
  ['GET', 'state', system.state],
  ['GET', 'loop', system.loop],
  ['GET', 'company', work.getCompany],
  ['GET', 'models', system.models],
  ['GET', 'config', system.config],
  ['GET', 'audit', system.auditList],
  ['POST', 'dispatch', system.dispatch],
  ['POST', 'cron/tick', system.tick],
  ['POST', 'digest/run', system.digestRun],
  ['POST', 'push/subscribe', push.subscribe],
  ['POST', 'push/unsubscribe', push.unsubscribe],
  ['POST', 'push/test', push.test],
  ['POST', 'push/ack', push.ack],
  ['POST', 'push/order', push.order],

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
  ['POST', 'templates/:id/use', catalog.useTemplate],
  ['GET', 'products', catalog.listProducts],
  ['POST', 'publish', catalog.publish],
  ['POST', 'menu/publish', catalog.publishMenu],
  ['GET', 'memory', catalog.listMemory],
  ['POST', 'memory', catalog.saveMemory],

  ['POST', 'chat', chat.chat],
  ['POST', 'llm', chat.llm],
  ['GET', 'messages', chat.messages],
  ['POST', 'callback', chat.callback],

  // ── execution layer (run token) ──────────────────────────────────────────
  ['POST', 'run/tool', runtime.runTool],
  ['POST', 'run/event', runtime.runEvent],
  ['POST', 'run/finish', runtime.runFinish],
  ['POST', 'run/review', runtime.saveReview],

  // ── execution layer (workspace) ─────────────────────────────────────────
  ['GET', 'sessions/:id/events', runtime.sessionEvents],
  ['GET', 'sessions/:id/files/:rest', runtime.sessionArtifact],
  ['GET', 'preview/:sid/:rest', runtime.preview],
  ['POST', 'tasks/:id/run', runtime.startTaskRun],
  ['POST', 'webby', runtime.webbyBuild],

  // ── intake → requirements.md → build ──────────────────────────────────
  ['POST', 'requirements/chat', requirements.chat],
  ['GET', 'requirements', requirements.list],
  ['GET', 'requirements/one', requirements.get],
  ['POST', 'build', builder.build],
  ['POST', 'parse/text', parsetext.text],
  ['GET', 'storage', storage.status],
  ['POST', 'storage/put', storage.upload],
  ['GET', 'storage/list', storage.listFiles],
  ['POST', 'storage/del', storage.remove],

  // ── menu engine ───────────────────────────────────────────────────────
  ['POST', 'extract', extract.extract],

  // ── clients (a client is a site + a booking system) ───────────────────
  ['GET', 'clients', clients.list],
  ['POST', 'clients', clients.create],
  ['PATCH', 'clients/:id', clients.patch],

  // ── bookings (client records) ────────────────────────────────────────
  ['GET', 'bookings', bookings.list],
  ['PATCH', 'bookings/:id', bookings.patch],
  ['GET', 'invoice', bookings.invoice],

  // ── published sites ──────────────────────────────────────────────────
  ['POST', 'sites', sites.build],
  ['GET', 'sites', sites.list],
  ['DELETE', 'sites/:id', sites.remove],

  // ── council (war room) ─────────────────────────────────────────────
  ['POST', 'council', council.convene],
  ['GET', 'council', council.listCouncil],
  ['POST', 'council/:id/approve', council.approve],

  // ── integrations vault ──────────────────────────────────────────────────
  ['GET', 'integrations', vault.listIntegrations],
  ['POST', 'integrations', vault.saveIntegration],
  ['POST', 'integrations/neon/provision', vault.provisionNeon],
  ['POST', 'integrations/:id/test', vault.testIntegration],
  ['DELETE', 'integrations/:id', vault.deleteIntegration],

  // ── crm ─────────────────────────────────────────────────────────────────
  ['GET', 'crm', crm.listContacts],
  ['POST', 'crm', crm.createContact],
  ['PATCH', 'crm/:id', crm.patchContact],
  ['GET', 'crm/:id/activities', crm.contactActivities],
  ['POST', 'crm/:id/activities', crm.addActivity],
  ['POST', 'crm/:id/task', crm.contactToTask],

  // ── docs ────────────────────────────────────────────────────────────────
  ['GET', 'docs', docs.listDocs],
  ['POST', 'docs', docs.createDoc],
  ['GET', 'docs/:id', docs.getDoc],
  ['PATCH', 'docs/:id', docs.patchDoc],
  ['DELETE', 'docs/:id', docs.deleteDoc],

  // ── channels ────────────────────────────────────────────────────────────
  ['GET', 'channels', channels.listChannels],
  ['GET', 'channels/:id/posts', channels.channelPosts],
  ['POST', 'channels/:id/posts', channels.postMessage],
];

function match(pattern: string, segments: string[]): Record<string, string> | null {
  const parts = pattern.split('/');
  const wildcard = parts[parts.length - 1] === ':rest';
  const fixed = wildcard ? parts.length - 1 : parts.length;
  if (wildcard ? segments.length < fixed : segments.length !== fixed) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < fixed; i++) {
    const part = parts[i];
    if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(segments[i]);
    else if (part !== segments[i]) return null;
  }
  if (wildcard) params.rest = segments.slice(fixed).map(decodeURIComponent).join('/');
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
    // Previews are generated code served to an iframe: public, but sandboxed by
    // the CSP header so it runs in an opaque origin.
    const isOpen = pattern === 'health' || pattern.startsWith('preview/');
    // The shop owner has a cookie, not the OS key: these three authenticate the
    // owner inside the handler, so the key gate must let them through.
    // `push/ack` comes from the service worker, which has no cookie to show.
    const isOwnerRoute = pattern.startsWith('push/') || pattern === 'push/ack';
    const RUN_TOKEN_ROUTES = new Set(['llm', 'callback', 'run/tool', 'run/event', 'run/finish', 'run/review']);
    let runSession: { id: string } | null = null;

    if (!isOpen && !isOwnerRoute && !(isCron ? cronAuthorised(request, env) || authorised(request, env) : authorised(request, env))) {
      // /llm and /callback also accept the per-session run token that the
      // dispatch payload carries, so Actions needs no repository secrets.
      const runToken = (request.headers.get('x-run-token') || '').trim();
      if (RUN_TOKEN_ROUTES.has(pattern) && runToken) {
        runSession = await sessionByRunToken(env, runToken);
      }
      if (!runSession) return fail('unauthorised', 401, 'unauthorised');
    }

    try {
      return await handler({ request, env, params, url, runSession });
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, code: 'error' }, e.status);
      // A D1 error quotes the statement and the column; the caller gets a code.
      console.error(`api ${request.method} /${path}`, e instanceof Error ? e.stack : e);
      return json({ error: 'internal error', code: 'internal' }, 500);
    }
  }

  return fail(`no route for ${request.method} /api/${path}`, 404, 'not_found');
};
