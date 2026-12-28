"""Import a GitHub skills pack (one SKILL.md per folder) into the library.

The pack is vendored under os/skills-pack/<pack>/ so the library is versioned in
git; this script mirrors it into D1 so a session can carry it in its prompt.

Usage: python3 scripts/import_skills.py anthropics-skills
"""
from __future__ import annotations

import json
import os
import pathlib
import sys
import urllib.request

ACCT, TOKEN = os.environ["CLOUDFLARE_ACCOUNT_ID"], os.environ["CLOUDFLARE_API_TOKEN"]
DB = "46e72c41-a131-4b28-89ec-a2a583a54f2c"
REPO = {"anthropics-skills": "anthropics/skills"}

CATEGORY = {
    "brand-guidelines": "design", "frontend-design": "design", "canvas-design": "design",
    "theme-factory": "design", "algorithmic-art": "design",
    "web-artifacts-builder": "engineering", "webapp-testing": "engineering",
    "mcp-builder": "engineering", "claude-api": "engineering", "skill-creator": "engineering",
    "docx": "office", "pdf": "office", "xlsx": "office", "pptx": "office",
    "doc-coauthoring": "product", "academy-guide": "product", "discernment-nudge": "product",
    "internal-comms": "marketing", "slack-gif-creator": "marketing",
}

# Who should carry each imported skill into a session.
ASSIGN = {
    "webby": ["web-artifacts-builder", "frontend-design"],
    "designer": ["brand-guidelines", "canvas-design", "theme-factory", "algorithmic-art"],
    "council-brand": ["brand-guidelines", "frontend-design"],
    "cto": ["mcp-builder", "claude-api"],
    "council-engineering": ["webapp-testing", "mcp-builder"],
    "quality-manager": ["webapp-testing", "skill-creator"],
    "council-quality": ["webapp-testing"],
    "product-manager": ["doc-coauthoring", "discernment-nudge"],
    "marketer": ["internal-comms", "slack-gif-creator"],
    "chief-of-staff": ["skill-creator", "discernment-nudge"],
    "support": ["doc-coauthoring", "academy-guide"],
    "finance": ["xlsx", "pdf"],
    "egytron": ["xlsx", "internal-comms"],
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


def frontmatter(text: str) -> tuple[dict, str]:
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end < 0:
        return {}, text
    meta: dict[str, str] = {}
    for line in text[3:end].strip().splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            meta[key.strip()] = value.strip()
    return meta, text[end + 4:].lstrip()


def main() -> None:
    pack = sys.argv[1] if len(sys.argv) > 1 else "anthropics-skills"
    root = pathlib.Path(__file__).resolve().parent.parent / "skills-pack" / pack
    if not root.is_dir():
        raise SystemExit(f"pack not found: {root}")
    source = f"github:{REPO.get(pack, pack)}"

    added = updated = 0
    for skill_md in sorted(root.glob("skills/*/SKILL.md")):
        name = skill_md.parent.name
        meta, body = frontmatter(skill_md.read_text(encoding="utf-8"))
        body = body.strip() or skill_md.read_text(encoding="utf-8")
        slug = f"gh-{name}"
        title = meta.get("name") or name
        desc = (meta.get("description") or title).strip()
        category = CATEGORY.get(name, "reference")
        files = [
            str(p.relative_to(skill_md.parent))
            for p in sorted(skill_md.parent.rglob("*"))
            if p.is_file()
        ][:80]
        if q("select id from os_skills where slug=?", [slug]):
            q(
                """update os_skills set name_ar=?, name_en=?, description=?, category=?,
                   body=?, files=?, source=? where slug=?""",
                [title, title, desc[:400], category, body[:12000], json.dumps(files), source, slug],
            )
            updated += 1
        else:
            q(
                """insert into os_skills (id, slug, name_ar, name_en, description, category,
                   body, files, source, created_at) values (?,?,?,?,?,?,?,?,?,datetime('now'))""",
                [f"skl_{slug}", slug, title, title, desc[:400], category,
                 body[:12000], json.dumps(files), source],
            )
            added += 1

    for agent, skills in ASSIGN.items():
        rows = q("select skills from os_agents where slug=?", [agent])
        if not rows:
            continue
        current = json.loads(rows[0]["skills"] or "[]")
        merged = current + [f"gh-{s}" for s in skills if f"gh-{s}" not in current]
        q("update os_agents set skills=? where slug=?", [json.dumps(merged), agent])

    total = q("select count(*) n from os_skills")[0]["n"]
    print(f"pack={pack} added={added} updated={updated} total={total}")
    for row in q("select category, count(*) n from os_skills group by category order by n desc"):
        print(f"  {row['category']}: {row['n']}")


if __name__ == "__main__":
    main()
