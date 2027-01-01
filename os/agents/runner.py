#!/usr/bin/env python3
"""Egytronic OS agent runtime.

A session is not a chat. The agent gets a tool protocol, calls tools that run
server-side (write_file, read_file, list_files, http_get, sql, delegate, plan),
and reports every step so the UI can stream it. Builder sessions ("webby") plan a
file set, write it with parallel sub-agents, then face a review council.

Standard library only. No Docker, no repository secrets: the dispatch payload
carries a per-session run token and the OS performs the model calls.
"""
from __future__ import annotations

import base64
import json
import os
import mcp
import sandbox
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

OS_URL = (os.environ.get("OS_URL") or "https://egytronic-os.pages.dev").rstrip("/")
LOG: list[str] = []
MAX_STEPS = 10
DEADLINE = time.time() + 16 * 60


def log(line: str) -> None:
    stamp = time.strftime("%H:%M:%S")
    LOG.append(f"[{stamp}] {line}")
    print(f"[{stamp}] {line}", flush=True)


def _post(path: str, run_token: str, payload: dict, timeout: int = 180) -> dict:
    req = urllib.request.Request(
        f"{OS_URL}/api/{path}",
        method="POST",
        data=json.dumps(payload).encode(),
        headers={
            "content-type": "application/json",
            "x-run-token": run_token,
            "user-agent": "egytronic-agent",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read().decode() or "{}")


class Session:
    def __init__(self, payload: dict):
        task = payload.get("task") if isinstance(payload.get("task"), dict) else {}
        for key in ("title", "detail", "department", "role", "capability", "kind"):
            if not payload.get(key) and task.get(key):
                payload[key] = task[key]
        self.payload = payload
        self.id = payload.get("session_id") or ""
        self.token = payload.get("run_token") or ""
        self.files: dict[str, str] = {}
        self._pool = None

    def local(self, name: str, args: dict) -> dict:
        if name == "run_shell":
            return sandbox.run_shell(self, args)
        if name == "git_clone":
            return sandbox.git_clone(self, args)
        return {"ok": False, "error": f"unknown local tool {name}"}

    def pool(self):
        """MCP servers named in the dispatch, started once per session."""
        if self._pool is None:
            names = (self.payload.get("task") or {}).get("mcp") or []
            if not names:
                self._pool = False
            else:
                root = sandbox._root(self.id)  # noqa: SLF001
                self._pool = mcp.Pool(list(names), root, log)
                self.emit("mcp", {"servers": list(names), "tools": len(self._pool.tools)})
        return self._pool or None

    def mcp_spec(self) -> str:
        pool = self.pool()
        return pool.spec() if pool else ""

    def emit(self, kind: str, payload: dict, agent: str | None = None) -> None:
        try:
            _post("run/event", self.token, {"kind": kind, "payload": payload, "agent": agent})
        except Exception as exc:  # noqa: BLE001
            log(f"event failed ({kind}): {str(exc)[:120]}")

    def status(self, text: str, agent: str | None = None) -> None:
        self.emit("status", {"text": text}, agent)

    def tool(self, name: str, args: dict) -> dict:
        if name in ("run_shell", "git_clone"):
            return self.local(name, args)
        if name in ("pip_install", "npm_install", "npm_run", "gh", "which"):
            return getattr(sandbox, name)(self, args)
        if name.startswith("mcp__"):
            pool = self.pool()
            if not pool:
                return {"ok": False, "error": "no MCP servers for this session"}
            res = pool.call(name, args)
            self.emit("mcp_call", {"tool": name, "ok": res.get("ok")})
            return res
        try:
            return _post("run/tool", self.token, {"tool": name, "args": args})
        except Exception as exc:  # noqa: BLE001
            log(f"tool {name} transport error: {exc}")
            return {"ok": False, "error": str(exc)[:300]}

    def llm(self, system: str, messages: list[dict]) -> str:
        res = _post("llm", self.token, {"system": system, "messages": messages}, timeout=240)
        text = (res or {}).get("text") or ""
        if res.get("provider"):
            log(f"model {res.get('provider')}/{res.get('model')} · {len(text)} chars")
        return text

    def finish(self, status: str, summary: str) -> None:
        try:
            _post("run/finish", self.token, {"status": status, "summary": summary})
        except Exception as exc:  # noqa: BLE001
            log(f"finish failed: {exc}")

    def review(self, reviews: list[dict]) -> dict:
        try:
            return _post("run/review", self.token, {"reviews": reviews})
        except Exception as exc:  # noqa: BLE001
            log(f"review failed: {exc}")
            return {"ok": False}


def extract_json(text: str) -> dict | None:
    """Models wrap JSON in prose or fences. Take the first balanced object."""
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.S)
    candidates = [fence.group(1)] if fence else []
    depth, start = 0, None
    for i, ch in enumerate(text):
        if ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}" and depth:
            depth -= 1
            if depth == 0 and start is not None:
                candidates.append(text[start : i + 1])
    for raw in candidates:
        try:
            obj = json.loads(raw)
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            continue
    return None


TOOL_SPEC = """\
الأدوات المتاحة (استدعِ أداة واحدة في كل رد):
- write_file {path, content}   اكتب ملفاً كاملاً في مساحة العمل (HTML/CSS/JS/SQL/MD).
- read_file {path}             اقرأ ملفاً كتبته.
- list_files {}                اعرف ما كتبته حتى الآن.
- http_get {url}               اجلب صفحة https (بحث/تحقق).
- sql {sql}                    استعلام قراءة فقط على قاعدة بيانات الشركة.
- delegate {agent, title, detail}   فوّض مهمة لوكيل آخر (يبدأ جلسة جديدة).
- plan {tasks:[{agent,title,detail}]}  وزّع خطة على عدة وكلاء.
- run_shell {cmd, cwd?, timeout?}  نفّذ أي أمر (حتى 600s): ls, python, node, build.
- pip_install {packages}       ثبّت حزم Python (pandas, requests, pillow…).
- npm_install {packages?, dev?} ثبّت حزم Node (بلا وسائط = npm install للمشروع).
- npm_run {script}             شغّل سكربت package.json (build, test, dev).
- gh {args}                    GitHub CLI: pr/issue/run/workflow/repo/api/release/search (المتوكن من الـrunner).
- which {name}                 هل الأداة موجودة وما نسختها.
- git_clone {repo, dest?}      استنسخ مستودعاً عاماً (owner/name) لتخصيصه.
- mcp__<server>__<tool>       أدوات MCP (ملفات، جلب صفحات، ذاكرة) — تظهر قائمة بأسمائها أدناه إن كانت مفعّلة.
- finish {summary}             أنهِ الجلسة بعد كتابة كل الملفات.

قاعدة صارمة: لا تقل إنك أنجزت شيئاً لم تكتبه بأداة. كل تسليم = ملفات حقيقية.
"""


def build_system(s: Session) -> str:
    p = s.payload
    skills = p.get("skills") or []
    skill_block = "\n\n".join(f"## {k.get('slug')}\n{k.get('body','')}" for k in skills if isinstance(k, dict))
    mcp_spec = s.mcp_spec()
    parts = [
        p.get("prompt") or "أنت وكيل تنفيذ في Egytronic — استوديو رقمي في القاهرة.",
        f"القسم: {p.get('department') or '—'}\nالدور: {p.get('role') or '—'}",
        f"# مهاراتك\n{skill_block}" if skill_block else "",
        "الهوية: برتقالي #FF6A00 على أسود #0b0b0b. عربي أولاً (RTL) وإنجليزي ثانياً. Alexandria للعناوين، Cairo للنص.",
        "لا تخترع أسعاراً أو شهادات عملاء أو أرقاماً. إذا احتجت قراراً تجارياً اطلبه.",
        TOOL_SPEC,
        mcp_spec,
        "أعد JSON فقط بالشكل: {\"thought\": \"سبب قصير\", \"tool\": \"اسم الأداة\", \"args\": {}}",
        "أو عند الإنهاء: {\"thought\": \"...\", \"tool\": \"finish\", \"args\": {\"summary\": \"ملخص التسليم\"}}",
    ]
    return "\n\n".join(x for x in parts if x)


def task_prompt(s: Session) -> str:
    p = s.payload
    return f"""المهمة: {p.get('title') or '—'}
التفاصيل: {p.get('detail') or '—'}
المخرج المطلوب: {p.get('capability') or 'تسليم عملي'}

ابدأ الآن. أول رد يجب أن يكون JSON فيه thought و tool."""


def run_loop(s: Session) -> tuple[str, bool]:
    s.pool()
    system = build_system(s)
    messages = [{"role": "user", "content": task_prompt(s)}]
    written: list[str] = []
    for step in range(1, MAX_STEPS + 1):
        if time.time() > DEADLINE:
            s.status("انتهى الوقت المتاح للجلسة — أُسلّم ما اكتمل.")
            break
        s.status(f"يفكّر… (خطوة {step})")
        text = s.llm(system, messages)
        if not text.strip():
            messages.append({"role": "user", "content": "الرد كان فارغاً. أعد JSON صالحاً."})
            continue
        obj = extract_json(text)
        if not obj:
            s.emit("thinking", {"text": text[:600], "step": step})
            messages.append({"role": "assistant", "content": text[:2000]})
            messages.append({"role": "user", "content": "لم أستطع قراءة JSON. أعد كائن JSON واحداً فقط بدون أي نص خارجي."})
            continue
        thought = str(obj.get("thought") or "").strip()
        if thought:
            s.emit("thinking", {"text": thought[:800], "step": step})
        tool = str(obj.get("tool") or "").strip()
        args = obj.get("args") if isinstance(obj.get("args"), dict) else {}
        if tool in ("finish", ""):
            return str(args.get("summary") or thought or "تم"), True
        shown = {k: (f"{len(str(v))} chars" if k == "content" else str(v)[:160]) for k, v in args.items()}
        s.emit("action", {"tool": tool, "args": shown, "step": step})
        result = s.tool(tool, args)
        if tool == "write_file" and result.get("ok"):
            written.append(str(args.get("path")))
            s.emit("cursor", {"agent": s.payload.get("agent_slug"), "path": args.get("path")})
        messages.append({"role": "assistant", "content": json.dumps(obj, ensure_ascii=False)[:1500]})
        messages.append({"role": "user", "content": "نتيجة الأداة:\n" + json.dumps(result, ensure_ascii=False)[:6000]})
    remaining = ", ".join(written) or "لا ملفات"
    return f"انتهت الجلسة بعد {MAX_STEPS} خطوة. الملفات: {remaining}", bool(written)


BUILDERS = [
    ("structure", "index.html", "بنية الصفحة الكاملة: هيدر، هيرو، أقسام، فوتر. HTML5 سليم، RTL، بدون مكتبات."),
    ("styles", "styles.css", "نظام تصميم كامل: متغيرات CSS، تخطيط Grid، responsive، حركة خفيفة."),
    ("behavior", "app.js", "تفاعل خفيف بدون مكتبات: قائمة الموبايل، تبديل الوضع، تحقق من الفورم."),
    ("data", "content.json", "محتوى الموقع كـ JSON: العناوين، الأقسام، الخدمات، الأسئلة الشائعة."),
]

CAPABILITY_BRIEF = {
    "website": "موقع تسويقي كامل (landing) جاهز للنشر.",
    "store": "متجر إلكتروني: كتالوج، سلة، دفع تجريبي، صفحة منتج.",
    "admin": "لوحة إدارة: KPIs، جدول، فلاتر، تفاصيل صف.",
    "pos": "نظام كاشير: شاشة بيع، أصناف، إجمالي، إيصال.",
    "crm": "واجهة CRM: خط أنابيب، بطاقات عملاء، نشاط.",
    "mobile": "واجهة تطبيق موبايل (PWA): شاشات، تبويبات، سلة/قائمة.",
    "portfolio": "معرض أعمال: شبكة مشاريع، حالة، تواصل.",
}

SCAFFOLD = """<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><link rel="stylesheet" href="styles.css"></head>
<body><header class="nav"><b>{title}</b><nav><a href="#services">الخدمات</a><a href="#contact">تواصل</a></nav></header>
<main><section class="hero"><h1>{title}</h1><p>{brief}</p><a class="cta" href="#contact">ابدأ الآن</a></section>
<section id="services" class="grid"><article class="card"><h3>خدمة</h3><p>وصف مختصر.</p></article></section></main>
<footer id="contact"><p>Egytronic · القاهرة</p></footer><script src="app.js"></script></body></html>"""

SCAFFOLD_CSS = """:root{--bg:#0b0b0b;--surface:#141414;--line:#2c2c2c;--ink:#f5f5f5;--muted:#9a9a9a;--accent:#FF6A00}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;line-height:1.7}
.nav{display:flex;justify-content:space-between;padding:18px 24px;border-bottom:1px solid var(--line)}
.nav a{color:var(--muted);margin-inline-start:16px;text-decoration:none}
.hero{padding:96px 24px;max-width:900px}h1{font-size:clamp(28px,6vw,56px);margin:0 0 16px}
.cta{display:inline-block;background:var(--accent);color:#000;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));padding:24px;max-width:1100px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:20px}
footer{padding:32px 24px;border-top:1px solid var(--line);color:var(--muted)}"""


CHROME_NOISE = (
    "EGYTRONICOS", "EGYTRONIC OS", "My Kortix", "COMPANY OPERATING SYSTEM", "نظرة عامة",
    "الموافقات", "التدقيق", "الأسراب", "المشغّلات", "المنتجات والقوالب", "الموصّلات",
    "الحكم والمراجعة", "الموقع والتحليلات", "Webby — الباني",
)


def clean_brief(text: str) -> str:
    """Drop lines that are our own dashboard chrome, not the client's brief.

    The chat router forwards page context, and the model happily reprints the
    sidebar as if it were the product. Keep only lines that carry real content.
    """
    kept = []
    for line in str(text or "").splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if any(noise in stripped for noise in CHROME_NOISE) and len(stripped) < 220:
            continue
        kept.append(stripped)
    return "\n".join(kept)[:800]


def build_gate(s: Session, capability: str) -> dict:
    """Run what we wrote. A file that never executed is a guess, not a delivery.

    The runner shares a filesystem with the filesystem MCP server, so the gate
    reads and executes files directly instead of asking a shell to find them.
    """
    checks: list[dict] = []
    # write_file is handled by the Pages function (D1 artifacts), so nothing is
    # on this disk yet: materialise the session files first, then execute them.
    root = os.path.join(sandbox._root(s.id), "_gate")  # noqa: SLF001
    for name, content in s.files.items():
        target = os.path.join(root, str(name).lstrip("/").replace("..", "_"))
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "w", encoding="utf-8") as handle:
            handle.write(content)
    on_disk = sorted(os.listdir(root)) if os.path.isdir(root) else []

    def record(step: str, ok: bool, code, out: str) -> None:
        checks.append({"step": step, "ok": ok, "code": code, "out": out[:240]})

    def path_of(name: str) -> str | None:
        for candidate in (name, os.path.join("workspace", name), os.path.join("site", name)):
            full = os.path.join(root, candidate)
            if os.path.isfile(full):
                return full
        return None

    for name in [p for p in s.files if p.endswith((".js", ".mjs", ".cjs"))][:4]:
        full = path_of(name)
        if not full:
            record(f"node --check {name}", False, None, f"not found; root has {on_disk[:12]}")
            continue
        res = s.tool("run_shell", {"cmd": f'node --check "{full}"', "timeout": 120, "author": "webby-build"})
        record(f"node --check {name}", bool(res.get("ok")), res.get("code"), str(res.get("output") or res.get("error") or ""))

    if "package.json" in s.files:
        full = path_of("package.json")
        if full:
            folder = os.path.dirname(full)
            res = s.tool("run_shell", {"cmd": f'cd "{folder}" && npm install --no-audit --no-fund', "timeout": 300, "author": "webby-build"})
            record("npm install", bool(res.get("ok")), res.get("code"), str(res.get("output") or res.get("error") or ""))
            if res.get("ok"):
                res = s.tool("run_shell", {"cmd": f'cd "{folder}" && npm run build', "timeout": 300, "author": "webby-build"})
                record("npm run build", bool(res.get("ok")), res.get("code"), str(res.get("output") or res.get("error") or ""))

    html = path_of("index.html")
    if html:
        try:
            body = open(html, encoding="utf-8").read()
            rtl = ('dir="rtl"' in body) or ("dir='rtl'" in body)
            lang = ('lang="ar"' in body) or ("lang='ar'" in body)
            viewport = 'name="viewport"' in body
            desc = 'name="description"' in body
            big = len(body) > 400
            record(
                "html structure",
                rtl and lang and viewport and desc and big,
                0 if (rtl and lang and viewport and desc and big) else 3,
                json.dumps({"bytes": len(body), "rtl": rtl, "lang": lang, "viewport": viewport, "desc": desc}),
            )
        except Exception as exc:  # noqa: BLE001
            record("html structure", False, None, str(exc)[:200])
    elif "index.html" in s.files:
        record("html structure", False, None, f"index.html not on disk; root has {on_disk[:12]}")

    passed = sum(1 for c in checks if c["ok"])
    s.emit("build", {"capability": capability, "checks": checks, "passed": passed, "total": len(checks), "root": on_disk[:12]})
    s.status(f"تحقق التنفيذ: {passed}/{len(checks)} فحوص ناجحة")
    return {"passed": passed, "total": len(checks), "checks": checks}


def run_builder(s: Session) -> tuple[str, bool]:
    """Plan a file set, write it with parallel sub-agents, then review it."""
    p = s.payload
    capability = str(p.get("capability") or "website")
    brief = clean_brief(f"{p.get('title')}\n{p.get('detail') or ''}")
    title = clean_brief(p.get("title") or "Egytronic")[:60]
    s.status("يخطّط هيكل الموقع…")
    s.emit("plan_start", {"capability": capability})

    system = (
        "أنت Webby — وكيل بناء مواقع في Egytronic. تبني ملفات حقيقية، لا تصف. "
        "الهوية: #FF6A00 على #0b0b0b، RTL، خطوط Alexandria/Cairo، بدون مكتبات خارجية. "
        "ممنوع أي رابط صورة خارجي: استخدم SVG inline أو تدرجات CSS أو رموز نصية فقط. "
        "كل صفحة HTML تحتاج meta description و Open Graph و JSON-LD (Organization وProduct/Service). "
        "لا تخترع أرقاماً أو شهادات. اكتب كوداً إنتاجياً نظيفاً مع aria-label للأزرار."
        + ("\n\n" + s.mcp_spec() if s.mcp_spec() else "")
    )
    jobs = [{"role": r, "path": path, "agent": f"webby-{r}", "instruction": ins} for r, path, ins in BUILDERS]
    others = ", ".join(j["path"] for j in jobs)

    def write_one(job: dict) -> dict:
        agent = job["agent"]
        if time.time() > DEADLINE:
            return {"path": job["path"], "ok": False, "error": "deadline"}
        s.status(f"{agent} يكتب {job['path']}…", agent)
        prompt = (
            f"المشروع: {title}\nالوصف: {brief}\nنوع المنتج: {CAPABILITY_BRIEF.get(capability, capability)}\n"
            f"ملفك: {job['path']} — {job['instruction']}\n"
            f"ملفات المشروع الأخرى: {others}.\n"
            "اكتب محتوى الملف كاملاً وجاهزاً. أعد JSON: {\"content\": \"...\"} فقط."
            + (" يجب أن يكون HTML5 كاملاً يربط styles.css و app.js، مع meta description وog: وJSON-LD." if job["path"].endswith(".html") else "")
            + (" استخدم SVG inline لكل الأيقونات والصور." if job["path"].endswith(".css") else "")
        )
        try:
            raw = s.llm(system, [{"role": "user", "content": prompt}])
        except Exception as exc:  # noqa: BLE001
            return {"path": job["path"], "ok": False, "error": str(exc)[:200]}
        obj = extract_json(raw) or {}
        content = str(obj.get("content") or obj.get("file") or "").strip()
        if not content and "<" in raw:
            content = raw.strip()
        if not content:
            return {"path": job["path"], "ok": False, "error": "empty"}
        s.files[job["path"]] = content
        res = s.tool("write_file", {"path": job["path"], "content": content, "author": agent})
        s.emit("cursor", {"agent": agent, "path": job["path"], "bytes": len(content)})
        return {"path": job["path"], "ok": bool(res.get("ok")), "bytes": len(content), "error": res.get("error")}

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(write_one, jobs))
    written = [r["path"] for r in results if r["ok"]]
    log(f"wrote {written}")

    if "index.html" not in written:
        scaffold = SCAFFOLD.format(title=title, brief=brief[:200])
        s.files["index.html"] = scaffold
        s.tool("write_file", {"path": "index.html", "content": scaffold, "author": "webby-scaffold"})
        written.append("index.html")
    if "styles.css" not in written:
        s.files["styles.css"] = SCAFFOLD_CSS
        s.tool("write_file", {"path": "styles.css", "content": SCAFFOLD_CSS, "author": "webby-scaffold"})
        written.append("styles.css")

    files = s.tool("list_files", {}).get("result", {}).get("files", [])
    s.emit("files", {"files": files})
    s.tool("write_file", {
        "path": "README.md",
        "content": f"# {title}\n\n{brief}\n\n## الملفات\n" + "\n".join(f"- {f['path']} ({f['bytes']} bytes)" for f in files) + "\n",
        "author": "webby",
    })
    verify_and_repair(s, system, title, brief, capability)
    gate = build_gate(s, capability)
    attempts = 0
    while gate["passed"] < gate["total"] and attempts < 2:
        attempts += 1
        s.status(f"الجيت فشل ({gate['passed']}/{gate['total']}) — إصلاح تلقائي {attempts}", "webby-build")
        for path, body in list(s.files.items()):
            if path.endswith(".html"):
                fixed = sandbox.normalize_html(body, title=title, desc=brief[:150])
                if fixed != body:
                    s.files[path] = fixed
                    s.tool("write_file", {"path": path, "content": fixed, "author": "webby-normalize"})
        gate = build_gate(s, capability)

    if gate["passed"] < gate["total"]:
        s.emit("gate_blocked", {"gate": gate, "attempts": attempts})
        return (
            f"التسليم متوقف: {gate['total'] - gate['passed']} فحص/فحوص فشلت بعد {attempts} محاولة إصلاح. "
            + "; ".join(f"{c['step']}: {str(c.get('out'))[:80]}" for c in gate["checks"] if not c["ok"]),
            False,
        )
    review_artifacts(s)
    return f"بُني {len(files)} ملفاً: " + ", ".join(f["path"] for f in files), True


def verify_and_repair(s: Session, system: str, title: str, brief: str, capability: str) -> None:
    """A deterministic gate before the council: catch what a browser would."""
    for path, body in list(s.files.items()):
        if path.endswith(".html"):
            fixed = sandbox.normalize_html(body, title=title, desc=brief[:150])
            if fixed != body:
                s.files[path] = fixed
                s.tool("write_file", {"path": path, "content": fixed, "author": "webby-normalize"})

    issues = sandbox.verify(s.files)
    s.emit("verify", {"issues": issues, "checked": len(s.files)})
    if not issues:
        s.status("الفحص الآلي نجح: لا أخطاء بنيوية", "webby-verify")
        return

    by_file: dict[str, list[str]] = {}
    for item in issues:
        by_file.setdefault(item["path"], []).append(item["issue"])

    for path, problems in list(by_file.items())[:2]:
        body = s.files.get(path)
        if not body:
            continue
        agent = f"webby-fix-{path.split('.')[-1]}"
        s.status(f"إصلاح {path}: {len(problems)} ملاحظة", agent)
        prompt = (
            f"المشروع: {title}\nالوصف: {brief[:600]}\nالملف: {path}\n"
            f"الملاحظات الواجب إصلاحها:\n- " + "\n- ".join(problems) + "\n\n"
            f"هذا محتواه الحالي:\n```\n{body[:9000]}\n```\n\n"
            "أصلح الملاحظات فقط دون تغيير الفكرة. أعد JSON: {\"content\": \"...\"} بالمحتوى الكامل."
        )
        try:
            raw = s.llm(system, [{"role": "user", "content": prompt}])
        except Exception as exc:  # noqa: BLE001
            log(f"repair {path} failed: {exc}")
            continue
        obj = extract_json(raw) or {}
        fixed = str(obj.get("content") or "").strip()
        if len(fixed) < 80:
            continue
        s.files[path] = fixed
        s.tool("write_file", {"path": path, "content": fixed, "author": agent})
        s.emit("cursor", {"agent": agent, "path": path, "bytes": len(fixed)})

    # Dead image refs are cheaper to fix here than to ask a model twice.
    placeholder = (
        "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600'>"
        "<rect width='600' height='600' fill='%23161616'/><text x='50%' y='52%' fill='%23FF6A00' "
        "font-size='28' text-anchor='middle' font-family='sans-serif'>Egytronic</text></svg>"
    )
    for path, body in list(s.files.items()):
        if not path.endswith(".html"):
            continue
        dead = re.findall(r'(?:src|href)="([^"]+\.(?:jpe?g|png|webp|gif|svg))"', body)
        fixed = body
        for ref in set(dead):
            if ref.lstrip("./") not in s.files and not ref.startswith(("http", "data:")):
                fixed = fixed.replace(f'"{ref}"', f'"{placeholder}"')
        if fixed != body:
            s.files[path] = fixed
            s.tool("write_file", {"path": path, "content": fixed, "author": "webby-fix-media"})

    after = sandbox.verify(s.files)
    # The fixer rewrites whole files and drops mechanical tags with them, so the
    # deterministic pass runs last, on whatever the fixer produced.
    for path, body in list(s.files.items()):
        if path.endswith(".html"):
            fixed = sandbox.normalize_html(body, title=title, desc=brief[:150])
            if fixed != body:
                s.files[path] = fixed
                s.tool("write_file", {"path": path, "content": fixed, "author": "webby-normalize"})
    after = sandbox.verify(s.files)
    s.emit("verify_final", {"issues": after, "fixed": len(issues) - len(after)})
    s.status(
        f"بعد الإصلاح: {len(after)} ملاحظة متبقية" if after else "الفحص الآلي نجح بعد الإصلاح",
        "webby-verify",
    )


def review_artifacts(s: Session) -> None:
    """The council of truth: three independent lenses, one verdict each."""
    index = s.tool("read_file", {"path": "index.html"}).get("result", {}).get("content", "")
    css = s.tool("read_file", {"path": "styles.css"}).get("result", {}).get("content", "")
    if not index:
        return
    lenses = [
        ("quality", "هل الصفحة كاملة وقابلة للنشر؟ هل النصوص حقيقية ومنطقية؟ هل توجد أقسام ناقصة؟"),
        ("brand", "هل الالتزام بالهوية (#FF6A00/#0b0b0b، RTL، عربية سليمة، تدرّج بصري) صحيح؟"),
        ("engineering", "هل الكود سليم؟ روابط الملفات صحيحة؟ لا مكتبات خارجية؟ accessibility أساسية؟"),
    ]
    snippet = f"index.html:\n{index[:6000]}\n\nstyles.css:\n{css[:3000]}"

    def one(lens: tuple[str, str]) -> dict:
        name, question = lens
        s.status(f"المجلس يراجع ({name})…", f"council-{name}")
        text = s.llm(
            "أنت عضو في مجلس الحقيقة. تراجع تسليماً حقيقياً وتصدر حكماً صارماً بلا مجاملة.",
            [{"role": "user", "content": question + "\n\n" + snippet + "\n\nأعد JSON: {\"verdict\":\"pass|changes\",\"score\":0-100,\"notes\":\"ملاحظات محددة\"}"}],
        )
        obj = extract_json(text) or {}
        verdict = "pass" if str(obj.get("verdict", "")).lower().startswith("pass") else "changes"
        try:
            score = int(obj.get("score") or 0)
        except (TypeError, ValueError):
            score = 0
        return {"lens": name, "reviewer": f"council-{name}", "verdict": verdict, "score": score, "notes": str(obj.get("notes") or "")[:2000]}

    with ThreadPoolExecutor(max_workers=3) as pool:
        reviews = list(pool.map(one, lenses))
    s.review(reviews)
    for r in reviews:
        s.emit("review_one", r, r["reviewer"])


def main() -> int:
    payload: dict = {}
    if os.environ.get("PAYLOAD"):
        try:
            payload = json.loads(os.environ["PAYLOAD"])
        except json.JSONDecodeError:
            log("PAYLOAD was not valid JSON")
    for key, env in (("session_id", "SESSION_ID"), ("task_id", "TASK_ID"), ("agent_slug", "AGENT_SLUG")):
        if not payload.get(key) and os.environ.get(env):
            payload[key] = os.environ[env]

    s = Session(payload)
    if not s.id or not s.token:
        log("payload is missing session_id or run_token")
        return 1

    log(f"session {s.id} · agent {payload.get('agent_slug')} · capability {payload.get('capability')}")
    s.emit("start", {"agent": payload.get("agent_slug"), "task": payload.get("title"), "capability": payload.get("capability")})

    is_builder = payload.get("agent_slug") == "webby" or payload.get("kind") == "builder"
    try:
        summary, ok = run_builder(s) if is_builder else run_loop(s)
    except Exception as exc:  # noqa: BLE001
        log(f"fatal: {exc}")
        s.finish("failed", f"فشل التشغيل: {str(exc)[:300]}")
        return 1

    s.finish("completed" if ok else "failed", summary[:4000])
    log("done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
