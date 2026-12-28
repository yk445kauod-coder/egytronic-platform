"""Skills live in git (skills/*.md) and are mirrored into D1 so a session can
carry the relevant ones in its prompt."""
import json, os, pathlib, urllib.request

ACCT, TOKEN = os.environ["CLOUDFLARE_ACCOUNT_ID"], os.environ["CLOUDFLARE_API_TOKEN"]
DB = "46e72c41-a131-4b28-89ec-a2a583a54f2c"

META = {
    "rtl-arabic": ("قواعد العربية وRTL", "Arabic RTL rules", "design"),
    "seo-aeo-geo": ("SEO + AEO + GEO", "SEO, answer and generative engines", "marketing"),
    "pwa-offline": ("PWA والأوفلاين", "PWA and offline", "engineering"),
    "commerce-conversion": ("تحويل المتاجر", "Commerce conversion", "product"),
    "pos-integrity": ("سلامة الكاشير", "POS integrity", "engineering"),
    "crm-pipeline": ("خط أنابيب المبيعات", "CRM pipeline", "sales"),
    "invoice-egypt": ("الفواتير المصرية", "Egyptian invoicing", "finance"),
    "security-review": ("مراجعة أمنية", "Security review", "engineering"),
    "a11y-audit": ("الوصولية", "Accessibility", "design"),
    "apk-capacitor": ("PWA إلى APK", "PWA to APK", "engineering"),
    "shopify-theme": ("ثيم Shopify", "Shopify theme", "engineering"),
    "motion-graphics": ("الموشن جرافيكس", "Motion graphics", "design"),
}

# who carries which skill into a session
ASSIGN = {
    "webby": ["rtl-arabic", "seo-aeo-geo", "commerce-conversion", "pwa-offline", "a11y-audit", "motion-graphics", "security-review"],
    "council-brand": ["rtl-arabic", "a11y-audit", "motion-graphics"],
    "council-engineering": ["security-review", "pwa-offline", "apk-capacitor"],
    "council-quality": ["security-review", "a11y-audit"],
    "designer": ["rtl-arabic", "a11y-audit", "motion-graphics", "shopify-theme"],
    "marketer": ["seo-aeo-geo", "commerce-conversion"],
    "sales": ["crm-pipeline", "invoice-egypt"],
    "finance": ["invoice-egypt"],
    "support": ["crm-pipeline"],
    "cto": ["security-review", "apk-capacitor", "pwa-offline"],
    "product-manager": ["commerce-conversion", "seo-aeo-geo"],
    "quality-manager": ["a11y-audit", "security-review"],
    "egytron": ["crm-pipeline", "invoice-egypt", "seo-aeo-geo"],
}


def q(sql, params=None):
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


root = pathlib.Path(__file__).resolve().parent.parent / "skills"
added = 0
for path in sorted(root.glob("*.md")):
    slug = path.stem
    if slug not in META:
        continue
    ar, en, cat = META[slug]
    body = path.read_text(encoding="utf-8")
    has = q("select id from os_skills where slug=?", [slug])
    if has:
        q("update os_skills set body=?, name_ar=?, name_en=?, category=?, description=? where slug=?",
          [body, ar, en, cat, body.strip().splitlines()[0][:160], slug])
    else:
        q("""insert into os_skills (id, slug, name_ar, name_en, description, category, body, source, created_at)
             values (?,?,?,?,?,?,?,?,datetime('now'))""",
          [f"skl_{slug}", slug, ar, en, body.strip().splitlines()[0][:160], cat, body, "egytronic"])
        added += 1

for agent, skills in ASSIGN.items():
    q("update os_agents set skills=? where slug=?", [json.dumps(skills), agent])

print(f"skills added={added} total={q('select count(*) n from os_skills')[0]['n']}")
print("agents with local tools:", q("select count(*) n from os_agents where slug in ('webby')")[0]["n"])
