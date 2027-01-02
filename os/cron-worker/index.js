// The bell ringer. A Pages project cannot schedule, and this account's five
// free Cron Triggers belong to other products, so the timer lives in a Durable
// Object: an alarm that re-arms itself every five minutes. A Worker alarm is
// the same machinery Cron Triggers use, needs no slot, and survives a failed
// tick because the alarm is re-armed in `finally`.
async function tick(env, search = '') {
  const url = `${(env.OS_URL || 'https://egytronic-os.pages.dev').replace(/\/$/, '')}/api/cron/tick${search}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'x-cron-secret': env.CRON_SECRET || '',
      // The OS records who rang so the health page can tell Cloudflare's own
      // timer apart from a GitHub job or a hand on the button.
      'x-cron-source': 'cloudflare-alarm',
      'content-type': 'application/json',
    },
    body: '{}',
  });
  const text = await res.text();
  return { status: res.status, body: text.slice(0, 2000) };
}

const EVERY = 5 * 60 * 1000;

export class Ticker {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  /** Arm the next wake. Called on the first visit and after every alarm. */
  async arm() {
    const at = Date.now() + EVERY;
    await this.state.storage.setAlarm(at);
    return at;
  }

  async fetch() {
    const at = await this.arm();
    return Response.json({ ok: true, armed_for: new Date(at).toISOString() });
  }

  async alarm() {
    let result;
    try {
      result = await tick(this.env);
      console.log('tick', JSON.stringify(result));
    } catch (e) {
      console.error('tick failed', e);
    } finally {
      await this.arm();
    }
    await this.state.storage.put('last', { at: Date.now(), result });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const id = env.TICKER.idFromName('egytronic-os');
    const stub = env.TICKER.get(id);

    if (url.pathname === '/tick') {
      const result = await tick(env, url.search);
      await stub.fetch('https://ticker/arm');
      return Response.json(result);
    }
    if (url.pathname === '/arm') return stub.fetch('https://ticker/arm');
    if (url.pathname === '/status') return stub.fetch('https://ticker/status');
    if (url.pathname === '/') {
      // A visit is also a heartbeat: if the alarm ever stopped, this restarts it.
      await stub.fetch('https://ticker/arm');
      return new Response('egytronic-os-cron', { headers: { 'content-type': 'text/plain' } });
    }
    return new Response('not found', { status: 404 });
  },
};
