"""Turn the powerup catalog into company skills.

The catalog is excellent documentation (77 capabilities, one folder each), but
the published binary is v0.4.0 while the catalog targets 0.18.0 and rejects
fields it now uses. Rather than ship a stale binary, the same content is served
the way the rest of the company already works: as skills in git + D1.
"""
from __future__ import annotations

import json
import os
import pathlib
import re
import urllib.request

ACCT, TOKEN = os.environ["CLOUDFLARE_ACCOUNT_ID"], os.environ["CLOUDFLARE_API_TOKEN"]
DB = "46e72c41-a131-4b28-89ec-a2a583a54f2c"
SOURCE = "github:yk445kauod-coder/powerup"

# catalog category -> owning department
OWNER = {
    "ai": "cto", "architecture": "cto", "automation": "devops", "data": "data",
    "design": "designer", "devops": "devops", "engineering": "cto",
    "frontend": "webby", "mobile": "webby", "operations": "hr-ops",
    "product": "product-manager", "quality": "quality-manager", "research": "marketer",
    "security": "council-engineering", "startup": "chief-of-staff", "writing": "marketer",
    "creator": "designer", "personal": "chief-of-staff", "community": "marketer",
}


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
    root = pathlib.Path(__file__).resolve().parent.parent / "powerups"
    added = updated = 0
    owners: dict[str, list[str]] = {}

    for md in sorted(root.glob("*/*/POWERUP.md")):
        category, name = md.parent.parent.name, md.parent.name
        body = md.read_text(encoding="utf-8").strip()
        if not body:
            continue
        # first heading line becomes the description
        desc = next((l.strip("# ").strip() for l in body.splitlines() if l.startswith("#")), name)
        slug = f"pw-{name}"
        if q("select id from os_skills where slug=?", [slug]):
            q("update os_skills set body=?, description=?, category=?, source=? where slug=?",
              [body[:12000], desc[:400], category, SOURCE, slug])
            updated += 1
        else:
            q("""insert into os_skills (id, slug, name_ar, name_en, description, category, body, source, created_at)
                 values (?,?,?,?,?,?,?,?,datetime('now'))""",
              [f"skl_{slug}", slug, name, name, desc[:400], category, body[:12000], SOURCE])
            added += 1
        owner = OWNER.get(category)
        if owner:
            owners.setdefault(owner, []).append(slug)

    for agent, skills in owners.items():
        rows = q("select skills from os_agents where slug=?", [agent])
        if not rows:
            continue
        current = json.loads(rows[0]["skills"] or "[]")
        merged = current + [s for s in skills if s not in current]
        q("update os_agents set skills=? where slug=?", [json.dumps(merged), agent])

    total = q("select count(*) n from os_skills")[0]["n"]
    print(f"powerups added={added} updated={updated} skills_total={total}")
    for row in q("select source, count(*) n from os_skills group by source order by n desc"):
        print(f"  {row['source']}: {row['n']}")


if __name__ == "__main__":
    main()
