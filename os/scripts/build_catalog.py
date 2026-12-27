#!/usr/bin/env python3
"""Builds the Egytronic product/template catalog from real GitHub repositories.

For every repo it verifies stars, language, description and SPDX licence through
the GitHub API, classifies the licence, and attaches the branding/customisation
steps the responsible agent runs for a client.

Outputs:
  os/data/catalog.json   (source of truth, committed)
  os/catalog.sql         (D1 seed, generated)

Usage: GITHUB_TOKEN=... python3 os/scripts/build_catalog.py
"""
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parents[1]
PERMISSIVE = {"MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "Unlicense", "CC0-1.0", "MPL-2.0"}

# (repo, category, use_case, department)
REPOS = [
    # ERP
    ("frappe/erpnext", "ERP", "نظام ERP كامل للمصنع والتوزيع", "engineering"),
    ("odoo/odoo", "ERP", "ERP + CRM + POS + محاسبة", "engineering"),
    ("idurar/idurar-erp-crm", "ERP", "ERP/CRM خفيف بـNode وReact", "engineering"),
    ("grocy/grocy", "ERP", "إدارة مخزون ومشتريات للمطاعم", "engineering"),
    ("dolibarr/dolibarr", "ERP", "ERP/CRM للشركات الصغيرة", "engineering"),
    ("ever-co/ever-gauzy", "ERP", "ERP/HR/محاسبة للفرق", "engineering"),
    # CRM
    ("twentyhq/twenty", "CRM", "CRM حديث بديل Salesforce", "sales"),
    ("krayin/laravel-crm", "CRM", "CRM Laravel خفيف للشركات الصغيرة", "sales"),
    ("espocrm/espocrm", "CRM", "CRM مفتوح للتتبع والمبيعات", "sales"),
    ("suitecrm/SuiteCRM", "CRM", "CRM للمبيعات وخدمة العملاء", "sales"),
    ("chatwoot/chatwoot", "CRM", "صندوق محادثات العملاء", "support"),
    # POS
    ("opensourcepos/opensourcepos", "POS", "نقاط بيع للمتاجر", "engineering"),
    # Admin dashboards
    ("Tabler/tabler", "Admin Dashboard", "لوحة إدارة HTML جاهزة", "design"),
    ("coreui/coreui-free-react-admin-template", "Admin Dashboard", "لوحة React للمشاريع الداخلية", "engineering"),
    ("ant-design/ant-design-pro", "Admin Dashboard", "لوحة إدارة React متقدمة", "engineering"),
    ("flatlogic/react-dashboard", "Admin Dashboard", "قالب لوحة تحكم React", "engineering"),
    ("creativetimofficial/material-dashboard", "Admin Dashboard", "لوحة Material للمنتجات", "design"),
    ("designrevision/shards-dashboard-react", "Admin Dashboard", "لوحة React خفيفة", "design"),
    ("tremorlabs/tremor", "Admin Dashboard", "مكونات رسوم ولوحات", "data"),
    # SaaS starters
    ("vercel/nextjs-subscription-payments", "SaaS Starter", "اشتراكات Stripe على Next.js", "engineering"),
    ("ixartz/SaaS-Boilerplate", "SaaS Starter", "SaaS starter بـAuth وMulti-tenant", "engineering"),
    ("nextjs/saas-starter", "SaaS Starter", "SaaS starter رسمي من Next.js", "engineering"),
    ("shadcn-ui/taxonomy", "SaaS Starter", "قالب Next.js حديث بـAuth وMDX", "engineering"),
    ("refinedev/refine", "SaaS Starter", "إطار لوحات إدارة وB2B apps", "engineering"),
    ("async-labs/saas", "SaaS Starter", "SaaS كامل بـTypeScript", "engineering"),
    ("blitz-js/blitz", "SaaS Starter", "Fullstack React framework", "engineering"),
    ("remix-run/remix", "SaaS Starter", "Fullstack React framework", "engineering"),
    # Backend / BaaS
    ("supabase/supabase", "Backend", "Postgres + Auth + Storage", "engineering"),
    ("pocketbase/pocketbase", "Backend", "Backend في ملف واحد", "engineering"),
    ("appwrite/appwrite", "Backend", "Backend مفتوح المصدر", "engineering"),
    ("strapi/strapi", "Backend", "Headless CMS", "engineering"),
    # E-commerce
    ("medusajs/medusa", "E-commerce", "متجر إلكتروني قابل للتوسع", "engineering"),
    ("vercel/commerce", "E-commerce", "متجر Next.js", "engineering"),
    ("saleor/saleor", "E-commerce", "متجر GraphQL", "engineering"),
    ("Shopify/hydrogen", "E-commerce", "واجهة متجر Shopify", "engineering"),
    ("spree/spree", "E-commerce", "متجر Ruby", "engineering"),
    ("woocommerce/woocommerce", "E-commerce", "متجر WordPress", "engineering"),
    ("bagisto/bagisto", "E-commerce", "متجر Laravel", "engineering"),
    # Booking
    ("calcom/cal.com", "Booking", "حجز مواعيد واجتماعات", "operations"),
    ("alextselegidis/easyappointments", "Booking", "حجز مواعيد للعيادات والصالونات", "operations"),
    ("snipe/snipe-it", "Internal Tools", "إدارة أصول وأجهزة الشركة", "operations"),
    ("Qloapps/QloApps", "Booking", "حجز فنادق", "operations"),
    # Invoicing / accounting
    ("InvoicePlane/InvoicePlane", "Invoicing", "فواتير وعروض أسعار", "finance"),
    ("solidinvoice/SolidInvoice", "Invoicing", "فواتير وعملاء", "finance"),
    ("firefly-iii/firefly-iii", "Invoicing", "إدارة مالية شخصية وشركات صغيرة", "finance"),
    ("frappe/books", "Invoicing", "محاسبة للشركات الصغيرة", "finance"),
    ("Kimai/kimai", "Invoicing", "تتبع وقت وفواتير", "finance"),
    # AI agents
    ("langgenius/dify", "AI Agents", "بناء تطبيقات LLM ووكلاء", "engineering"),
    ("FlowiseAI/Flowise", "AI Agents", "بناء وكلاء بصرياً", "engineering"),
    ("n8n-io/n8n", "AI Agents", "أتمتة سير العمل", "operations"),
    ("activepieces/activepieces", "AI Agents", "أتمتة مفتوحة", "operations"),
    ("crewAIInc/crewAI", "AI Agents", "فرق وكلاء متعاونة", "engineering"),
    ("microsoft/autogen", "AI Agents", "وكلاء متعددون", "engineering"),
    ("langchain-ai/langchain", "AI Agents", "إطار تطبيقات LLM", "engineering"),
    ("All-Hands-AI/OpenHands", "AI Agents", "وكيل برمجي كامل", "engineering"),
    ("browser-use/browser-use", "AI Agents", "أتمتة المتصفح بالوكلاء", "engineering"),
    ("Significant-Gravitas/AutoGPT", "AI Agents", "منصة وكلاء مستقلة", "engineering"),
    ("assafelovic/gpt-researcher", "AI Agents", "بحث تقارير بالوكلاء", "marketing"),
    # Landing pages
    ("StartBootstrap/startbootstrap-landing-page", "Landing Page", "صفحة هبوط بسيطة", "marketing"),
    ("tailwindtoolbox/Landing-Page", "Landing Page", "صفحة هبوط Tailwind", "marketing"),
    ("cruip/tailwind-landing-page-template", "Landing Page", "صفحة هبوط Tailwind احترافية", "marketing"),
    ("cruip/open-react-template", "Landing Page", "صفحة هبوط React", "marketing"),
    # Design systems
    ("shadcn-ui/ui", "Design System", "مكونات React قابلة للنسخ", "design"),
    ("storybookjs/storybook", "Design System", "توثيق واختبار المكونات", "design"),
    ("radix-ui/primitives", "Design System", "مكونات وصول عالية", "design"),
    ("chakra-ui/chakra-ui", "Design System", "مكتبة مكونات React", "design"),
    ("mui/material-ui", "Design System", "مكونات Material", "design"),
    ("adobe/react-spectrum", "Design System", "مكونات Adobe", "design"),
    ("carbon-design-system/carbon", "Design System", "نظام تصميم IBM", "design"),
    ("primer/react", "Design System", "نظام تصميم GitHub", "design"),
    ("tailwindlabs/tailwindcss", "Design System", "إطار CSS للمشاريع السريعة", "design"),
    ("ant-design/ant-design", "Design System", "مكتبة مكونات React", "design"),
    # Project / internal tools
    ("makeplane/plane", "Internal Tools", "إدارة مشاريع ومهام", "operations"),
    ("appsmithorg/appsmith", "Internal Tools", "بناء أدوات داخلية", "engineering"),
    ("ToolJet/ToolJet", "Internal Tools", "أدوات داخلية منخفضة الكود", "engineering"),
    ("nocodb/nocodb", "Internal Tools", "Airtable مفتوح", "operations"),
    ("budibase/budibase", "Internal Tools", "تطبيقات داخلية", "engineering"),
]

CUSTOMISE = {
    "ERP": ["تشغيل المشروع محلياً وفق README", "استبدال الهوية (شعار/ألوان/خط) بهوية Egytronic", "ضبط الفواتير والضرائب للسوق المصري (ضريبة قيمة مضافة 14%)", "ترجمة الواجهة للعربية وRTL", "نشر للعميل مع نسخة احتياطية يومية"],
    "CRM": ["تشغيل محلي وربط قاعدة البيانات", "تطبيق هوية العميل", "ضبط مراحل البيع والقوائم المخصصة", "ربط قناة المحادثة (واتساب/بريد)", "تدريب العميل وتسليم دليل"],
    "POS": ["تشغيل النسخة المحلية", "تطبيق الهوية على الإيصالات والشاشة", "ضبط الضريبة والدفع (كاش/فيزا/محفظة)", "دعم الطباعة الحرارية 80mm", "نسخة احتياطية يومية"],
    "Admin Dashboard": ["تشغيل القالب", "استبدال الهوية والألوان", "ربط API الحقيقي للعميل", "تعريب وRTL", "إضافة صلاحيات المستخدمين"],
    "SaaS Starter": ["تشغيل محلي وإعداد متغيرات البيئة", "تطبيق الهوية", "ربط الدفع (Paymob/Stripe حسب العميل)", "تعريب وRTL", "إعداد النشر"],
    "Backend": ["تشغيل محلي", "إعداد الجداول والصلاحيات", "تعريب رسائل الأخطاء", "نسخ احتياطي", "مراقبة"],
    "E-commerce": ["تشغيل المتجر محلياً", "تطبيق الهوية", "ضبط الشحن والدفع المصري", "تعريب المنتجات والواجهة", "إعداد SEO"],
    "Booking": ["تشغيل محلي", "تطبيق الهوية", "ضبط المواعيد والتقويم", "دفع عربون", "تعريب"],
    "Invoicing": ["تشغيل محلي", "تطبيق هوية الفواتير", "ضبط الضريبة المصرية", "تعريب", "تصدير PDF"],
    "AI Agents": ["تشغيل محلي", "ربط مزوّد موديل مجاني (Gemini/OpenRouter)", "تعريب الواجهة والبرومبت", "تطبيق الهوية", "نشر على Cloudflare/GitHub Actions"],
    "Landing Page": ["تشغيل محلي", "استبدال النصوص بمنتج العميل", "تطبيق الهوية", "تحسين SEO والسرعة", "ربط نموذج التواصل"],
    "Design System": ["تشغيل محلي", "استخراج الألوان والخطوط لهوية Egytronic", "بناء 10 مكونات أساسية", "توثيق", "تصدير"],
    "Internal Tools": ["تشغيل محلي", "تطبيق الهوية", "ربط مصادر بيانات العميل", "تعريب", "صلاحيات"],
}


def fetch(repo: str, token: str) -> dict | None:
    url = f"https://api.github.com/repos/{repo}"
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json", "User-Agent": "egytronic-catalog"})
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            return json.load(res)
    except urllib.error.HTTPError as e:
        print(f"  ! {repo}: HTTP {e.code}", file=sys.stderr)
    except Exception as e:  # noqa: BLE001
        print(f"  ! {repo}: {e}", file=sys.stderr)
    return None


def q(value):
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def main() -> int:
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or ""
    entries = []
    for repo, category, use_case, department in REPOS:
        data = fetch(repo, token)
        if not data or data.get("message"):
            continue
        license_info = data.get("license") or {}
        spdx = license_info.get("spdx_id") or "unknown"
        if spdx in (None, "NOASSERTION"):
            spdx = "unknown"
        if spdx in PERMISSIVE:
            license_class = "permissive"
        elif spdx == "unknown":
            license_class = "unverified"
        else:
            license_class = "restricted"
        entry = {
            "repo": repo,
            "name": data.get("name") or repo.split("/")[-1],
            "url": data.get("html_url"),
            "stars": data.get("stargazers_count", 0),
            "stack": data.get("language") or "",
            "license": spdx,
            "license_class": license_class,
            "category": category,
            "use_case": use_case,
            "description": (data.get("description") or "").strip()[:400],
            "department": department,
            "archived": bool(data.get("archived")),
            "pushed_at": data.get("pushed_at"),
            "customization": CUSTOMISE.get(category, []),
            "verified": True,
            "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        entries.append(entry)
        print(f"  + {repo:48s} {spdx:16s} {entry['stars']:>7} ★ {license_class}")
        time.sleep(0.15)

    entries.sort(key=lambda e: (e["category"], -e["stars"]))
    out = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "GitHub REST API /repos/{owner}/{repo}",
        "licence_policy": "permissive = sellable product; restricted = reference only; unverified = check before use",
        "count": len(entries),
        "by_class": {
            c: sum(1 for e in entries if e["license_class"] == c)
            for c in ("permissive", "restricted", "unverified")
        },
        "templates": entries,
    }
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "catalog.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")

    lines = ["-- Generated by os/scripts/build_catalog.py from verified GitHub metadata.", "PRAGMA foreign_keys = ON;", ""]
    for e in entries:
        tid = "tpl_" + e["repo"].replace("/", "_").lower()
        lines.append(
            "INSERT OR REPLACE INTO os_templates (id, name, repo, url, stars, stack, license, license_class, category, use_case, description, department, customization, verified, fetched_at, created_at) VALUES ("
            + ", ".join([
                q(tid), q(e["name"]), q(e["repo"]), q(e["url"]), str(e["stars"]), q(e["stack"]),
                q(e["license"]), q(e["license_class"]), q(e["category"]), q(e["use_case"]),
                q(e["description"]), q(e["department"]), q(json.dumps(e["customization"], ensure_ascii=False)),
                "1", q(e["fetched_at"]), "datetime('now')",
            ]) + ");"
        )
        if e["license_class"] == "permissive":
            pid = "prd_" + e["repo"].replace("/", "_").lower()
            lines.append(
                "INSERT OR REPLACE INTO os_products (id, name, template_id, repo, stack, license, use_case, department, price_egp, status, customization, created_at) VALUES ("
                + ", ".join([
                    q(pid), q(f"Egytronic {e['name']}"), q(tid), q(e["repo"]), q(e["stack"]),
                    q(e["license"]), q(e["use_case"]), q(e["department"]), "0", q("ready"),
                    q(json.dumps(e["customization"], ensure_ascii=False)), "datetime('now')",
                ]) + ");"
            )
    (ROOT / "catalog.sql").write_text("\n".join(lines), encoding="utf-8")

    print(f"\ncatalog: {len(entries)} templates, {out['by_class']}")
    return 0 if entries else 1


if __name__ == "__main__":
    raise SystemExit(main())
