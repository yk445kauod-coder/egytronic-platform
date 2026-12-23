import test from "node:test";
import assert from "node:assert/strict";

import { clean, text, int, EMAIL, escapeHtml, mdText, htmlToMarkdown } from "../worker/lib/text.js";
import { sha256, hashIp, hashPassword, checkPassword, b64url, randomToken, s256 } from "../worker/lib/crypto.js";
import { json, body, bearer } from "../worker/lib/http.js";
import worker from "../worker/index.js";

// A D1 stand-in: each test registers the answers its statements expect.
function fakeDb(handler) {
  return {
    prepare(sql) {
      const stmt = {
        params: [],
        bind(...params) { stmt.params = params; return stmt; },
        first() { return Promise.resolve(handler(sql, stmt.params)?.row ?? null); },
        all() { const r = handler(sql, stmt.params) ?? {}; return Promise.resolve({ results: r.rows ?? [] }); },
        run() { return Promise.resolve(handler(sql, stmt.params)?.run ?? { success: true }); },
      };
      return stmt;
    },
  };
}

const call = (path, init = {}, env = {}) => worker.fetch(new Request("https://egytronic.pages.dev" + path, init), env);

test("clean collapses whitespace and honours the cap", () => {
  assert.equal(clean("  أهلاً   بك  ", 40), "أهلاً بك");
  assert.equal(clean("abcdef", 3), "abc");
  assert.equal(clean(null, 10), "");
  assert.equal(clean(42, 10), "");
});

test("text keeps inner spacing and never throws on non-strings", () => {
  assert.equal(text("a  b", 10), "a  b");
  assert.equal(text("abcdef", 3), "abc");
  assert.equal(text(undefined, 3), "");
});

test("int falls back when the value is not a number", () => {
  assert.equal(int("42"), 42);
  assert.equal(int("x", 7), 7);
  assert.equal(int(undefined, null), null);
});

test("EMAIL accepts ordinary addresses and rejects malformed ones", () => {
  assert.ok(EMAIL.test("yousef@egytronic.dev"));
  assert.ok(!EMAIL.test("yousef@egytronic"));
  assert.ok(!EMAIL.test("nobody"));
});

test("escapeHtml closes every character that can break out of markup", () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
  assert.equal(escapeHtml(null), "");
});

test("mdText strips tags and decodes the entities the site emits", () => {
  assert.equal(mdText("<b>سعر</b>&nbsp;معلن"), "سعر معلن");
});

test("htmlToMarkdown drops chrome, hidden decoration and keeps block breaks", () => {
  const md = htmlToMarkdown(
    '<body><a class="skip">skip</a><header><span>menu</span></header>' +
      '<main><span aria-hidden="true">01</span><h1>خمس باقات</h1><p><strong>سعر</strong> معلن</p></main>' +
      '<footer>footer</footer></body>'
  );
  assert.ok(!md.includes("menu"), "header is stripped");
  assert.ok(!md.includes("footer"), "footer is stripped");
  assert.ok(!md.includes("01"), "aria-hidden counters are stripped");
  assert.match(md, /^# خمس باقات$/m, "the heading keeps its own line");
  assert.match(md, /\*\*سعر\*\* معلن/);
});

test("link and pre tags are not mistaken for list items and paragraphs", () => {
  const md = htmlToMarkdown('<body><link rel="preload" href="/x.png"><h1>ع</h1><ul><li>أ</li></ul><pre>code</pre></body>');
  assert.equal(md, "# ع\n - أ\n code\n");
});

test("a body tag is never mistaken for bold text", () => {
  const md = htmlToMarkdown('<body id="top"><h1>خمس</h1><p><b>EG</b> · egytronic.pages.dev</p></body>');
  assert.equal(md, "# خمس\n\n**EG** · egytronic.pages.dev\n");
});

test("a strong that wraps a whole block does not flatten the page", () => {
  const md = htmlToMarkdown("<body><p><strong><h2>قسم</h2><p>نص</p></strong></p></body>");
  assert.match(md, /## قسم/);
  assert.ok(md.split("\n").length > 1, "line breaks survive inline formatting");
});

test("htmlToMarkdown keeps headings, links and list items", () => {
  const md = htmlToMarkdown('<body><nav>skip</nav><h2>الأسعار</h2><p>سعر <a href="/pricing/">معلن</a></p><ul><li>لوجو</li></ul></body>');
  assert.match(md, /^## الأسعار$/m);
  assert.match(md, /\[معلن\]\(\/pricing\/\)/);
  assert.match(md, /^\s*- لوجو$/m);
  assert.ok(!md.includes("skip"), "nav is stripped");
});

test("sha256 matches the published vector", async () => {
  assert.equal(await sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("hashIp is stable, salted and short enough to store", async () => {
  const a = await hashIp("203.0.113.7", "salt-a");
  assert.equal(a, await hashIp("203.0.113.7", "salt-a"));
  assert.notEqual(a, await hashIp("203.0.113.7", "salt-b"));
  assert.equal(a.length, 24);
});

test("b64url output is URL safe and randomToken carries its prefix", () => {
  const token = b64url(new Uint8Array([251, 255, 190, 0]));
  assert.ok(!/[+/=]/.test(token));
  const agent = randomToken("ega_");
  assert.ok(agent.startsWith("ega_"));
  assert.ok(agent.length > 30);
  assert.notEqual(agent, randomToken("ega_"));
});

test("s256 is the base64url of the SHA-256 digest", async () => {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("verifier")));
  assert.equal(await s256("verifier"), b64url(digest));
});

test("passwords verify, and a tampered hash does not", async () => {
  const stored = await hashPassword("correct horse battery staple");
  assert.match(stored, /^pbkdf2\$100000\$/);
  assert.equal(await checkPassword("correct horse battery staple", stored), true);
  assert.equal(await checkPassword("wrong", stored), false);
  assert.equal(await checkPassword("correct horse battery staple", stored.replace(/\$[^$]+$/, "$AAAA")), false);
  assert.equal(await checkPassword("anything", "not-a-hash"), false);
  assert.equal(await checkPassword("anything", ""), false);
});

test("json sets the api headers callers depend on", async () => {
  const res = json({ ok: true }, 201, { "x-extra": "1" });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("x-extra"), "1");
  assert.deepEqual(await res.json(), { ok: true });
});

test("body tolerates a malformed payload instead of throwing", async () => {
  const req = new Request("https://x.dev/", { method: "POST", body: "not json" });
  assert.deepEqual(await body(req), {});
});

test("bearer reads the header, the admin header and the query form", () => {
  const url = new URL("https://egytronic.pages.dev/api/x?token=q");
  assert.equal(bearer(new Request("https://egytronic.pages.dev/", { headers: { authorization: "Bearer abc" } }), url), "abc");
  assert.equal(bearer(new Request("https://egytronic.pages.dev/", { headers: { "x-admin-token": "adm" } }), url), "adm");
  assert.equal(bearer(new Request("https://egytronic.pages.dev/"), url), "q");
  assert.equal(bearer(new Request("https://egytronic.pages.dev/"), new URL("https://egytronic.pages.dev/")), "");
});

test("GET /api/health reports the store when D1 answers", async () => {
  const res = await call("/api/health", {}, { DB: fakeDb(() => ({ row: { n: 4 } })) });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, db: true, inquiries: 4 });
});

test("GET /api/health says db:false when the binding is missing", async () => {
  const res = await call("/api/health");
  assert.deepEqual(await res.json(), { ok: false, db: false });
});

test("POST /api/contact rejects short names, bad emails and short messages", async () => {
  const env = { DB: fakeDb(() => ({})) };
  const send = (payload) => call("/api/contact", { method: "POST", body: JSON.stringify(payload) }, env);
  assert.equal((await send({ name: "a", email: "a@b.co", message: "0123456789" })).status, 400);
  assert.deepEqual(await (await send({ name: "يوسف", email: "bad", message: "0123456789" })).json(), { ok: false, code: "email" });
  assert.deepEqual(await (await send({ name: "يوسف", email: "a@b.co", message: "short" })).json(), { ok: false, code: "message" });
});

test("POST /api/contact answers the honeypot with a silent success", async () => {
  const res = await call("/api/contact", { method: "POST", body: JSON.stringify({ website: "spam" }) }, { DB: fakeDb(() => ({})) });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
});

test("POST /api/contact refuses to work without a database", async () => {
  const res = await call("/api/contact", { method: "POST", body: "{}" });
  assert.equal(res.status, 503);
});

test("the console api is closed to anonymous callers", async () => {
  for (const path of ["/api/inquiries", "/api/invoices", "/api/clients", "/api/team"]) {
    const res = await call(path, {}, { DB: fakeDb(() => ({ row: null })) });
    assert.ok([401, 403].includes(res.status), `${path} leaked ${res.status}`);
  }
});

test("an unknown api path answers like any other closed route, never as assets", async () => {
  const res = await call("/api/definitely-not-a-route", {}, { DB: fakeDb(() => ({ row: null })) });
  assert.equal(res.status, 401, "anonymous callers learn nothing about which api paths exist");
  assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8");
});

test("OPTIONS is answered for every path", async () => {
  const res = await call("/api/anything", { method: "OPTIONS" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});

test("a markdown client gets the page as text/markdown", async () => {
  const env = {
    ASSETS: {
      fetch: async () => new Response("<html><body><h1>خمس باقات</h1><p>من 5,000 جنيه</p></body></html>", {
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    },
  };
  const res = await call("/pricing/", { headers: { accept: "text/markdown" } }, env);
  assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8");
  const md = await res.text();
  assert.match(md, /^# خمس باقات$/m);
  assert.ok(res.headers.get("x-markdown-tokens"));
});
