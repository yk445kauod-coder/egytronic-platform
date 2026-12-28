"""Apply company.toml to D1 — the company-as-code entry point.

    python3 scripts/apply_company.py --plan    # what would change, nothing written
    python3 scripts/apply_company.py --apply   # write it

Departments, policies and model chain are recorded in os_settings; agent blocks
are validated (skills must exist) and then patched, so the file stays the single
source of truth without recreating rows.
"""
from __future__ import annotations

import json
import os
import pathlib
import sys
import tomllib
import urllib.request

ACCT, TOKEN = os.environ["CLOUDFLARE_ACCOUNT_ID"], os.environ["CLOUDFLARE_API_TOKEN"]
DB = "46e72c41-a131-4b28-89ec-a2a583a54f2c"
ROOT = pathlib.Path(__file__).resolve().parent.parent


def q(sql: str, params=None):
    body = {"sql": sql, "params": params} if params else {"sql": sql}
    req = urllib.request.Request(
        f"https://api.cloudflare.com/client/v4/accounts/{ACCT}/d1/database/{DB}/query",
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {TOKEN}", "content-type": "application/json"},
    )
    res = json.load(urllib.request.urlopen(req))
    if not res.get("success"):
        raise SystemExit(res)
    return res["result"][0]["results"]


def main() -> None:
    apply = "--apply" in sys.argv
    doc = tomllib.loads((ROOT / "company.toml").read_text(encoding="utf-8"))

    known_skills = {r["slug"] for r in q("select slug from os_skills")}
    known_agents = {r["slug"] for r in q("select slug from os_agents")}
    departments = {d["slug"]: d for d in doc.get("department", [])}

    changes: list[str] = []
    problems: list[str] = []

    for agent in doc.get("agent", []):
        slug = agent["slug"]
        if slug not in known_agents:
            problems.append(f"agent {slug}: not in D1 (add it in the UI first)")
            continue
        missing = [s for s in agent.get("skills", []) if s not in known_skills]
        if missing:
            problems.append(f"agent {slug}: unknown skills {missing}")
        row = q("select department, tools, skills, model from os_agents where slug=?", [slug])[0]
        skills = [s for s in agent.get("skills", []) if s in known_skills]
        if skills and json.dumps(skills) != row["skills"]:
            changes.append(f"agent {slug}: skills -> {len(skills)} ({', '.join(skills[:3])}…)")
        if agent.get("tools") and json.dumps(agent["tools"]) != row["tools"]:
            changes.append(f"agent {slug}: tools -> {', '.join(agent['tools'])}")
        if agent.get("model") and agent["model"] != row["model"]:
            changes.append(f"agent {slug}: model -> {agent['model']}")

    for slug, dept in departments.items():
        present = q("select count(*) n from os_agents where department=?", [slug])[0]["n"]
        if not present:
            problems.append(f"department {slug}: no agents assigned")
        else:
            changes.append(f"department {slug} ({dept['name']}): {present} agents, owns {dept['owns']}")

    changes.append(f"policy: shell={doc['policy']['allow_shell']} installs={doc['policy']['allow_package_install']} "
                   f"gh={doc['policy']['allow_github_cli']} max_shell={doc['policy']['max_shell_seconds']}s")
    changes.append(f"models: {' -> '.join(doc['models']['chain'])}")

    print(f"company.toml: {len(departments)} departments, {len(doc.get('agent', []))} agent overrides")
    for line in changes:
        print("  ~", line)
    for line in problems:
        print("  !", line)

    if not apply:
        print("\nplan only. re-run with --apply")
        return

    for agent in doc.get("agent", []):
        slug = agent["slug"]
        if slug not in known_agents:
            continue
        skills = [s for s in agent.get("skills", []) if s in known_skills]
        if skills:
            q("update os_agents set skills=?, updated_at=datetime('now') where slug=?", [json.dumps(skills), slug])
        if agent.get("tools"):
            q("update os_agents set tools=? where slug=?", [json.dumps(agent["tools"]), slug])
        if agent.get("model"):
            q("update os_agents set model=? where slug=?", [agent["model"], slug])

    snapshot = {
        "company": doc["company"], "brand": doc["brand"], "models": doc["models"],
        "policy": doc["policy"], "departments": list(departments.keys()),
    }
    payload = json.dumps(snapshot, ensure_ascii=False)
    q("""insert into os_settings (key, value, updated_at) values ('company', ?, datetime('now'))
         on conflict(key) do update set value=excluded.value, updated_at=datetime('now')""", [payload])
    q("""insert into os_audit (id, action, actor, detail, created_at)
         values (?, 'company.apply', 'apply_company.py', ?, datetime('now'))""",
      [f"aud_{os.urandom(6).hex()}", json.dumps({"changes": len(changes), "problems": problems}, ensure_ascii=False)])
    print("\napplied.")


if __name__ == "__main__":
    main()
