#!/usr/bin/env python3
"""Egytronic OS agent runner.

One GitHub Actions job = one agent session. The OS dispatch payload carries the
agent prompt, its skills and the task, plus a per-session run token. The runner
calls the OS for the completion and posts the result back, so no workspace key
and no model key ever lives in this repository.

Standard library only. No Docker.
"""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.request

OS_URL = (os.environ.get("OS_URL") or "https://egytronic-os.pages.dev").rstrip("/")
LOG: list[str] = []


def log(line: str) -> None:
    stamp = time.strftime("%H:%M:%S")
    LOG.append(f"[{stamp}] {line}")
    print(f"[{stamp}] {line}", flush=True)


def call(path: str, method: str, run_token: str, body: dict | None = None, timeout: int = 180) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        f"{OS_URL}/api/{path}",
        method=method,
        data=data,
        headers={
            "content-type": "application/json",
            "x-run-token": run_token,
            "user-agent": "egytronic-agent",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read().decode() or "{}")


def build_system(payload: dict) -> str:
    skills = payload.get("skills") or []
    skill_block = "\n\n".join(f"## {s.get('slug')}\n{s.get('body', '')}" for s in skills if isinstance(s, dict))
    parts = [
        payload.get("prompt") or "أنت وكيل تنفيذ في Egytronic.",
        f"القسم: {payload.get('department') or '—'}\nالدور: {payload.get('role') or '—'}",
        f"# مهاراتك\n{skill_block}" if skill_block else "",
        "قواعد: اكتب بالعربية أولاً. لا تخترع أسعاراً أو أرقاماً أو شهادات عملاء. "
        "أعد مخرَجاً عملياً جاهزاً للتسليم: ملخص في 3 أسطر، ثم المخرَج، ثم خطوات التحقق. "
        "إذا كان التسليم يحتاج قراراً بشرياً (سعر، عقد، نشر للعميل) أضف سطراً أخيراً بالشكل: "
        "APPROVAL: عنوان القرار | ملخص في سطر.",
    ]
    return "\n\n".join(p for p in parts if p)


def parse_approval(text: str) -> tuple[str, dict | None]:
    approval = None
    kept: list[str] = []
    for line in text.splitlines():
        if line.strip().upper().startswith("APPROVAL:"):
            body = line.split(":", 1)[1].strip()
            title, _, summary = body.partition("|")
            approval = {
                "title": (title.strip() or "موافقة على تسليم")[:200],
                "summary": summary.strip()[:1000],
                "risk": "medium",
            }
        else:
            kept.append(line)
    return "\n".join(kept).strip(), approval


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

    session_id = payload.get("session_id")
    run_token = payload.get("run_token")
    if not session_id or not run_token:
        log("payload is missing session_id or run_token")
        return 1

    log(f"session {session_id} · task {payload.get('task_id')} · agent {payload.get('agent_slug')}")
    log(f"skills: {', '.join(s.get('slug', '?') for s in (payload.get('skills') or [])) or 'none'}")

    system = build_system(payload)
    user = f"""المهمة: {payload.get('title') or '—'}
التفاصيل: {payload.get('detail') or '—'}

نفّذ المهمة الآن وأعد:
1) ملخصاً في 3 أسطر.
2) المخرَج العملي (قائمة أو مستند قصير).
3) خطوات التحقق (Definition of Done)."""

    started = time.time()
    try:
        result = call("llm", "POST", run_token, {
            "system": system,
            "messages": [{"role": "user", "content": user}],
        })
        text = result.get("text") or ""
        provider = f"{result.get('provider')}/{result.get('model')}"
        log(f"model ok {provider} in {round(time.time() - started, 1)}s")
    except Exception as exc:  # noqa: BLE001
        log(f"model failed {str(exc)[:300]}")
        try:
            call("callback", "POST", run_token, {
                "session_id": session_id,
                "status": "failed",
                "result": "فشل تشغيل الموديلات المجانية.",
                "log": "\n".join(LOG),
                "agent": payload.get("agent_slug"),
            })
        except Exception as cb:  # noqa: BLE001
            log(f"callback failed: {cb}")
        return 1

    if not text.strip():
        log("empty completion")
        text = "(empty completion)"

    result_text, approval = parse_approval(text)
    tokens = (len(system) + len(user) + len(text)) // 4

    memory = [{
        "path": f"memory/sessions/{session_id}.md",
        "title": (payload.get("title") or "session")[:120],
        "content": (
            f"# {payload.get('title') or 'Session'}\n\n"
            f"- agent: {payload.get('agent_slug')}\n- provider: {provider}\n- task: {payload.get('task_id')}\n"
            f"- at: {time.strftime('%Y-%m-%d %H:%M')} UTC\n\n## Result\n{result_text[:4000]}\n"
        ),
        "tags": ["session", payload.get("agent_slug") or "agent"],
    }]

    try:
        call("callback", "POST", run_token, {
            "session_id": session_id,
            "status": "completed",
            "result": result_text[:19000],
            "log": "\n".join(LOG)[-19000:],
            "tokens": tokens,
            "model": provider,
            "provider": provider,
            "agent": payload.get("agent_slug"),
            "memory": memory,
            "approval": approval,
        })
    except Exception as exc:  # noqa: BLE001
        log(f"callback failed: {exc}")
        return 1

    print("\n--- RESULT ---\n" + result_text[:3000], flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
