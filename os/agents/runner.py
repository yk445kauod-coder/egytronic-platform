#!/usr/bin/env python3
"""One task, one agent, on a GitHub Actions runner.

No Docker, no model key, no workspace key: the dispatch payload carries a
per-session run token, and the OS makes the model call server-side. The job's
only two jobs are to ask and to report.

    OS_URL=https://egytronic-os.pages.dev PAYLOAD='{"session_id":…,"run_token":…}' \
        python3 os/agents/runner.py
"""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request

OS = (os.environ.get("OS_URL") or "https://egytronic-os.pages.dev").rstrip("/")


def log(line: str) -> None:
    print(line, flush=True)


def payload() -> dict:
    raw = os.environ.get("PAYLOAD") or ""
    try:
        body = json.loads(raw) if raw.strip() else {}
    except json.JSONDecodeError:
        body = {}
    if body.get("session_id"):
        return body
    return {
        "session_id": os.environ.get("SESSION_ID", ""),
        "task_id": os.environ.get("TASK_ID", ""),
        "agent_slug": os.environ.get("AGENT_SLUG", ""),
        "run_token": os.environ.get("RUN_TOKEN", ""),
        "task": {},
        "skills": [],
    }


def call(path: str, body: dict, token: str, timeout: int = 120) -> tuple[int, dict]:
    req = urllib.request.Request(
        f"{OS}/api/{path}",
        data=json.dumps(body).encode(),
        headers={
            "content-type": "application/json",
            "x-run-token": token,
            "user-agent": "egytronic-agent",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, json.loads(res.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        raw = e.read().decode(errors="replace")
        try:
            return e.code, json.loads(raw or "{}")
        except json.JSONDecodeError:
            return e.code, {"error": raw[:400]}
    except Exception as e:  # network, DNS, timeout
        return 0, {"error": str(e)}


def emit(token: str, kind: str, data: dict) -> None:
    status, _ = call("run/event", {"kind": kind, "payload": data}, token, timeout=30)
    if status != 200:
        log(f"event {kind} not recorded ({status})")


def system_prompt(p: dict) -> str:
    task = p.get("task") or {}
    parts = [
        p.get("prompt") or "أنت وكيل في شركة Egytronic. نفّذ المهمة وارجّع النتيجة فقط.",
        "",
        "قواعد ثابتة:",
        "- عربي هو الأصل، والإنجليزي ترجمة.",
        "- ممنوع تختلق أرقام أو أسعار أو شهادات عملاء أو تواريخ. اللي مش متأكد منه قوله.",
        "- لو المهمة محتاجة معلومة ناقصة، اكتب في الآخر سطر يبدأ بـ«محتاج:» وبعده السؤال.",
        "- رجّع شغل نهائي قابل للتسليم، مش خطة.",
    ]
    if task.get("role"):
        parts += ["", f"دورك: {task['role']}"]
    if task.get("department"):
        parts += [f"القسم: {task['department']}"]
    for skill in p.get("skills") or []:
        body = str(skill.get("body") or "").strip()
        if body:
            parts += ["", f"مهارة مستخدمة — {skill.get('slug')}:", body]
    return "\n".join(parts)


def instruction(p: dict) -> str:
    task = p.get("task") or {}
    title = task.get("title") or "مهمة بدون عنوان"
    detail = (task.get("detail") or "").strip()
    body = f"المهمة: {title}"
    if detail:
        body += f"\n\nالتفاصيل:\n{detail}"
    if task.get("capability"):
        body += f"\n\nالنوع: {task['capability']}"
    return body


def main() -> int:
    p = payload()
    session_id = str(p.get("session_id") or "")
    token = str(p.get("run_token") or "")
    if not session_id or not token:
        log("no session_id/run_token in the payload — the OS has to dispatch this job, not a manual run")
        return 2

    agent = p.get("agent_slug") or "agent"
    task_id = p.get("task_id") or None
    log(f"session {session_id} · agent {agent} · task {task_id}")
    emit(token, "start", {"agent": agent, "task_id": task_id})

    started = time.time()
    status, res = call(
        "llm",
        {"system": system_prompt(p), "messages": [{"role": "user", "content": instruction(p)}]},
        token,
        timeout=180,
    )
    if status != 200 or not str(res.get("text") or "").strip():
        reason = res.get("error") or f"llm returned {status}"
        log(f"failed: {reason}")
        emit(token, "error", {"error": reason})
        call(
            "callback",
            {"session_id": session_id, "status": "failed", "result": "", "log": reason[:2000]},
            token,
        )
        return 1

    text = str(res["text"]).strip()
    model = res.get("model") or ""
    took = round(time.time() - started)
    log(f"{len(text)} chars from {res.get('provider')}/{model} in {took}s")
    emit(token, "text", {"text": text, "agent": agent})

    # «محتاج: …» is the agent asking a human. That is not a finished task, so the
    # session says so instead of pretending it delivered something.
    waiting = [line for line in text.splitlines() if line.strip().startswith("محتاج:")]
    call(
        "callback",
        {
            "session_id": session_id,
            "status": "completed",
            "result": text,
            "log": f"{model} · {took}s" + (" · محتاج إجابة" if waiting else ""),
            "model": model,
        },
        token,
    )
    if waiting:
        emit(token, "needs_input", {"question": waiting[0].strip()[:600]})
    log("done")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
