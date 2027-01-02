#!/usr/bin/env python3
"""Build the template catalog from GitHub's own answers.

Two sources, both verified against the API rather than written from memory:
a curated list of widely used business templates, and topic searches for the
categories where the curated list is thin. A row is kept only if GitHub reports
a permissive license, the repo is not archived, and it looks like software
rather than a starred list.
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

TOKEN = os.environ.get("GITHUB_TOKEN", "")
PERMISSIVE = {"MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "CC0-1.0", "Unlicense"}

STEPS = {
    "erp": ["استبدال اسم الشركة والألوان", "تعريب الحقول والقوائم", "ربط الفواتير بالضريبة المصرية", "إعداد المستخدمين والصلاحيات"],
    "crm": ["استبدال الهوية", "استيراد قاعدة العملاء", "ضبط مراحل البيع", "ربط واتساب"],
    "pos": ["ضبط الأصناف والأسعار", "طبع الإيصال", "ربط المخزون", "تدريب الكاشير"],
    "admin dashboard": ["استبدال الألوان والخط", "ربط بيانات العميل", "إخفاء الأقسام غير المستخدمة"],
    "saas starter": ["الهوية", "بوابة الدفع المحلي", "خطط الأسعار"],
    "ecommerce": ["الهوية والصور", "الشحن والمحافظات", "الدفع عند الاستلام", "ربط المخزون"],
    "booking": ["الهوية", "الخدمات والمدد", "تذكير واتساب"],
    "invoice": ["الهوية", "ضريبة القيمة المضافة", "ترقيم الفواتير", "تصدير للإكسل"],
    "landing page": ["الهوية والنصوص", "نموذج تواصل", "تحسين سرعة وأرشفة"],
    "design system": ["الألوان والخطوط", "المكوّنات المستخدمة فقط"],
    "ai agent": ["الهوية", "توصيل الموديل", "حدود الصلاحيات"],
    "helpdesk": ["الهوية", "قنوات الدعم (واتساب/بريد)", "قوالب الردود", "تقارير سرعة الرد"],
    "analytics": ["الهوية", "ربط مصادر البيانات", "لوحات جاهزة للعميل", "صلاحيات المشاهدة"],
    "project management": ["الهوية", "أعمدة اللوحة تناسب الشغل", "ربط الفريق", "تقارير أسبوعية"],
    "docs": ["الهوية", "هيكل المحتوى", "البحث العربي", "ربط الموقع"],
}
ARABIC = {
    "erp": "نظام إدارة موارد", "crm": "إدارة عملاء ومتابعة", "pos": "نقطة بيع كاشير",
    "admin dashboard": "لوحة تحكم إدارية", "saas starter": "منصة اشتراكات",
    "ecommerce": "متجر إلكتروني", "booking": "حجز مواعيد", "invoice": "فواتير ومحاسبة",
    "landing page": "صفحة هبوط", "design system": "نظام تصميم", "ai agent": "وكيل ذكاء اصطناعي",
    "helpdesk": "دعم عملاء", "analytics": "تحليلات ولوحات بيانات",
    "project management": "إدارة مشاريع", "docs": "قاعدة معرفة ودوكيومنتيشن",
}
DEPARTMENT = {
    "erp": "engineering", "crm": "sales", "pos": "engineering", "admin dashboard": "engineering",
    "saas starter": "engineering", "ecommerce": "engineering", "booking": "engineering",
    "invoice": "finance", "landing page": "marketing", "design system": "design", "ai agent": "engineering",
    "helpdesk": "support", "analytics": "data", "project management": "operations", "docs": "support",
}

CURATED = {
    "erp": ["frappe/erpnext", "odoo/odoo", "akaunting/akaunting", "inventree/InvenTree", "ronknight/InventorySystem"],
    "crm": ["krayin/laravel-crm", "twentyhq/twenty", "espocrm/espocrm", "monicahq/monica"],
    "pos": ["FreeOpenSourcePOS/FloCafe", "angkosal/laravel-pos", "shanmugharajk/react-point-of-sale",
            "bagashiz/go-pos", "fajarghifar/laravel-point-of-sale"],
    "admin dashboard": ["tabler/tabler", "ColorlibHQ/AdminLTE", "ant-design/ant-design-pro", "marmelab/react-admin",
                        "refinedev/refine", "satnaing/shadcn-admin", "coreui/coreui-free-bootstrap-admin-template",
                        "akveo/ngx-admin", "PanJiaChen/vue-element-admin", "epicmaxco/vuestic-admin"],
    "saas starter": ["leerob/next-saas-starter", "Blazity/next-saas-starter", "ixartz/Next-js-Boilerplate",
                     "vercel/nextjs-subscription-payments", "boxyhq/saas-starter-kit"],
    "ecommerce": ["medusajs/medusa", "saleor/saleor", "spree/spree", "sylius/sylius", "vendure-ecommerce/vendure"],
    "booking": ["calcom/cal.com"],
    "invoice": ["solidinvoice/solidinvoice", "InvoicePlane/InvoicePlane", "hql287/Manta"],
    "landing page": ["issaafalkattan/react-landing-page-template", "ixartz/Next-JS-Landing-Page-Starter-Template",
                     "cruip/open-react-template", "nordicgiant2/react-nice-resume-template"],
    "design system": ["shadcn-ui/ui", "mui/material-ui", "radix-ui/primitives", "uswds/uswds"],
    "ai agent": ["langchain-ai/langchain", "langflow-ai/langflow", "browser-use/browser-use", "OpenHands/OpenHands"],
    "helpdesk": ["chatwoot/chatwoot", "zammad/zammad", "freescout-help-desk/freescout"],
    "analytics": ["apache/superset", "umami-software/umami", "PostHog/posthog", "metabase/metabase"],
    "project management": ["kanboard/kanboard", "wekan/wekan", "mattermost/focalboard"],
    "docs": ["BookStackApp/BookStack", "facebook/docusaurus", "squidfunk/mkdocs-material"],
}

# A search can file a repo under the wrong shelf; these are corrections, and the
# drops are repos whose licence is fine but whose product is not what we sell.
MOVE = {"Django-CRM/Django-CRM": "crm", "andrewdwallo/erpsaas": "erp"}
DROP = {"btcpayserver/btcpayserver", "ANovokmet/svelte-gantt", "LalanaChami/Pharmacy-Mangment-System",
        "yjjnls/awesome-blockchain", "ownthink/Jiagu", "smilelight/lightNLP"}

SEARCH = {
    "erp": "topic:erp stars:>500",
    "crm": "topic:crm stars:>800",
    "booking": "topic:appointment-scheduling stars:>150",
    "invoice": "topic:invoicing stars:>100",
    "pos": "topic:point-of-sale stars:>150",
    "admin dashboard": "topic:admin-dashboard stars:>1500",
    "saas starter": "topic:saas-starter stars:>300",
    "ecommerce": "topic:ecommerce stars:>1500",
    "landing page": "topic:landing-page stars:>800",
    "analytics": "topic:analytics stars:>2000",
    "helpdesk": "topic:helpdesk stars:>500",
    "project management": "topic:kanban stars:>700",
    "docs": "topic:documentation stars:>3000",
}


def api(path):
    req = urllib.request.Request(
        "https://api.github.com" + path,
        headers={"accept": "application/vnd.github+json", "user-agent": "egytronic-catalog",
                 **({"authorization": f"Bearer {TOKEN}"} if TOKEN else {})},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def license_of(item):
    return (item.get("license") or {}).get("spdx_id") or "NOASSERTION"


def looks_like_software(item):
    """Spam and star-farmed lists pass every license filter; forks do not."""
    stars = item.get("stargazers_count", 0)
    forks = item.get("forks_count", 0)
    return stars >= 200 and forks >= 15 and forks >= stars / 60


def usable(item):
    return (license_of(item) in PERMISSIVE and not item.get("archived")
            and not item.get("fork") and looks_like_software(item))


def row_for(item, category):
    return {
        "name": item["name"], "repo": item["full_name"], "url": item["html_url"],
        "stars": item["stargazers_count"], "stack": item.get("language") or "",
        "license": license_of(item), "category": category, "use_case": ARABIC[category],
        "description": (item.get("description") or "")[:400], "department": DEPARTMENT[category],
        "customization": STEPS[category],
    }


PRICES = {"erp": 9000, "crm": 7000, "pos": 6000, "admin dashboard": 5000, "saas starter": 8000,
          "ecommerce": 7000, "booking": 4500, "invoice": 5000, "landing page": 2500,
          "design system": 4000, "ai agent": 8000, "helpdesk": 6000, "analytics": 7000,
          "project management": 5500, "docs": 4000}


def sql_str(value):
    if value is None:
        return "NULL"
    return "'" + str(value).replace("'", "''") + "'"


def emit_sql(rows):
    """Rewrite both shelves: a template nobody can buy, and a product with no
    template behind it, are two ways of lying to the shop."""
    out = ["-- generated by scripts/build_templates.py — do not edit by hand",
           "DELETE FROM os_products;", "DELETE FROM os_templates;"]
    for r in rows:
        tid = "tpl_" + r["repo"].lower().replace("/", "_").replace(".", "_")[:40]
        out.append(
            "INSERT INTO os_templates (id, name, repo, url, stars, stack, license, license_class, category, "
            "use_case, description, department, customization, verified, fetched_at) VALUES ("
            + ", ".join([
                sql_str(tid), sql_str(r["name"]), sql_str(r["repo"]), sql_str(r["url"]), str(r["stars"]),
                sql_str(r["stack"]), sql_str(r["license"]), sql_str("permissive"), sql_str(r["category"]),
                sql_str(r["use_case"]), sql_str(r["description"]), sql_str(r["department"]),
                sql_str(json.dumps(r["customization"], ensure_ascii=False)), "1", "datetime('now')",
            ]) + ");"
        )
        out.append(
            "INSERT INTO os_products (id, name, template_id, repo, stack, license, use_case, department, "
            "price_egp, status, customization) VALUES ("
            + ", ".join([
                sql_str("prd_" + tid[4:]), sql_str(f"{r['use_case']} — {r['name']}"), sql_str(tid),
                sql_str(r["repo"]), sql_str(r["stack"]), sql_str(r["license"]), sql_str(r["use_case"]),
                sql_str(r["department"]), str(PRICES.get(r["category"], 5000)), sql_str("ready"),
                sql_str(json.dumps(r["customization"], ensure_ascii=False)),
            ]) + ");"
        )
    with open("catalog/templates.sql", "w") as f:
        f.write("\n".join(out) + "\n")


def main():
    rows, seen = [], set()
    for category, repos in CURATED.items():
        for full in repos:
            if "/" not in full or "..." in full or full.lower() in seen:
                continue
            try:
                item = api(f"/repos/{full}")
            except Exception as e:
                print(f"skip {full}: {e}", file=sys.stderr)
                continue
            if not usable(item):
                print(f"skip {full}: {license_of(item)}", file=sys.stderr)
                continue
            seen.add(full.lower())
            rows.append(row_for(item, category))
            time.sleep(0.4)

    for category, query in SEARCH.items():
        try:
            items = api("/search/repositories?q=" + urllib.parse.quote(query) + "&sort=stars&per_page=10").get("items", [])
        except Exception as e:
            print(f"search {category}: {e}", file=sys.stderr)
            items = []
        for item in items:
            # GitHub reports the same repository with different casing across
            # endpoints, and `repo` is UNIQUE, so the key is lowercased.
            if item["full_name"].lower() in seen or item["full_name"] in DROP or not usable(item):
                continue
            seen.add(item["full_name"].lower())
            rows.append(row_for(item, MOVE.get(item["full_name"], category)))
        time.sleep(2)

    rows.sort(key=lambda r: (r["category"], -r["stars"]))
    uniq, by_repo = [], set()
    for r in rows:
        key = r["repo"].lower()
        if key in by_repo:
            continue
        by_repo.add(key)
        uniq.append(r)
    rows = uniq
    os.makedirs("catalog", exist_ok=True)
    with open("catalog/templates.json", "w") as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    emit_sql(rows)
    print(f"{len(rows)} templates")
    for r in rows:
        print(f"  {r['category']:<15} {r['license']:<12} {r['stars']:>7} {r['repo']}")


if __name__ == "__main__":
    main()
