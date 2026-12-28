"""Capacity catalog: only permissive licences (MIT/Apache/BSD) are marked as
safe to resell; copyleft and custom-licence projects are recorded but flagged."""
import json, os, sys, urllib.request

ACCT, TOKEN = os.environ["CLOUDFLARE_ACCOUNT_ID"], os.environ["CLOUDFLARE_API_TOKEN"]
DB = "46e72c41-a131-4b28-89ec-a2a583a54f2c"

T = [
    # commerce
    ("medusajs/medusa", "Medusa", "Node/TS", "MIT", "permissive", "ecommerce", "متجر كامل بمنتجات وسلة ومدفوعات", "store"),
    ("vendure-ecommerce/vendure", "Vendure", "Node/TS", "MIT", "permissive", "ecommerce", "منصة تجارة GraphQL قابلة للتوسع", "store"),
    ("saleor/saleor", "Saleor", "Python/GraphQL", "BSD-3-Clause", "permissive", "ecommerce", "تجارة headless متعددة القنوات", "store"),
    ("bagisto/bagisto", "Bagisto", "PHP/Laravel", "MIT", "permissive", "ecommerce", "متجر Laravel للسوق المصري", "store"),
    ("vercel/commerce", "Next.js Commerce", "Next.js", "MIT", "permissive", "ecommerce", "واجهة متجر Next.js جاهزة", "store"),
    ("Shopify/dawn", "Shopify Dawn", "Liquid", "MIT", "permissive", "ecommerce", "ثيم Shopify رسمي سريع", "store"),
    ("opensourcepos/opensourcepos", "Open Source POS", "PHP", "MIT", "permissive", "pos", "كاشير ومخزون", "pos"),
    ("grocy/grocy", "Grocy", "PHP", "MIT", "permissive", "erp", "مخزون ومشتريات ومهام منزلية/مطاعم", "erp"),
    # erp / crm / finance
    ("krayin/laravel-crm", "Krayin CRM", "PHP/Laravel", "MIT", "permissive", "crm", "CRM كامل: leads وعروض", "crm"),
    ("InvoicePlane/InvoicePlane", "InvoicePlane", "PHP", "MIT", "permissive", "invoices", "فواتير وعروض عملاء", "finance"),
    ("solidinvoice/solidinvoice", "SolidInvoice", "PHP/Symfony", "MIT", "permissive", "invoices", "فواتير ودورات دفع", "finance"),
    ("killbill/killbill", "Kill Bill", "Java", "Apache-2.0", "permissive", "billing", "اشتراكات وفواتير متكررة", "finance"),
    # admin / saas starters
    ("Tabler/tabler", "Tabler", "HTML/TS", "MIT", "permissive", "admin", "لوحة إدارة كاملة", "engineering"),
    ("ColorlibHQ/AdminLTE", "AdminLTE", "HTML/Bootstrap", "MIT", "permissive", "admin", "قالب لوحة إدارة كلاسيكي", "engineering"),
    ("coreui/coreui-free-react-admin-template", "CoreUI React Admin", "React", "MIT", "permissive", "admin", "لوحة React إدارية", "engineering"),
    ("ant-design/ant-design-pro", "Ant Design Pro", "React/TS", "MIT", "permissive", "admin", "لوحة مؤسسية كاملة", "engineering"),
    ("shadcn-ui/ui", "shadcn/ui", "React/Tailwind", "MIT", "permissive", "design-system", "مكوّنات واجهة تُنسخ وتُخصّص", "design"),
    ("tremorlabs/tremor", "Tremor", "React/Tailwind", "Apache-2.0", "permissive", "design-system", "مكوّنات لوحات ورسوم", "design"),
    ("vercel/nextjs-subscription-payments", "Next.js SaaS Starter", "Next.js", "MIT", "permissive", "saas", "اشتراكات + مصادقة + دفع", "engineering"),
    ("ixartz/Next-js-Boilerplate", "Next.js Boilerplate", "Next.js", "MIT", "permissive", "saas", "بداية SaaS مع اختبارات", "engineering"),
    ("cruip/open-react-template", "Open React Template", "React/Tailwind", "MIT", "permissive", "landing", "لاندنج تسويقي سريع", "design"),
    ("appsmithorg/appsmith", "Appsmith", "TS/Java", "Apache-2.0", "permissive", "admin", "بناء أدوات داخلية بالسحب", "engineering"),
    # docs / editors
    ("BookStackApp/BookStack", "BookStack", "PHP", "MIT", "permissive", "docs", "ويكي/مستندات منظمة", "product"),
    ("ueberdosis/tiptap", "Tiptap", "TS", "MIT", "permissive", "editor", "محرر نصوص غني (Notion-like)", "engineering"),
    ("codex-team/editor.js", "Editor.js", "TS", "Apache-2.0", "permissive", "editor", "محرر بلوكات", "engineering"),
    # pwa / mobile
    ("ionic-team/ionic-framework", "Ionic", "TS", "MIT", "permissive", "mobile", "تطبيقات موبايل بواجهة ويب", "engineering"),
    ("ionic-team/capacitor", "Capacitor", "TS", "MIT", "permissive", "mobile", "تحويل PWA إلى APK", "engineering"),
    ("GoogleChromeLabs/bubblewrap", "Bubblewrap", "TS/Java", "Apache-2.0", "permissive", "mobile", "TWA: PWA → APK عبر Google Play", "engineering"),
    ("pwa-builder/pwa-starter", "PWA Starter", "TS", "MIT", "permissive", "pwa", "بداية PWA مع service worker", "engineering"),
    ("vite-pwa/vite-plugin-pwa", "Vite PWA", "TS", "MIT", "permissive", "pwa", "PWA لأي مشروع Vite", "engineering"),
    # ai agents
    ("crewAIInc/crewAI", "CrewAI", "Python", "MIT", "permissive", "ai-agents", "أسراب وكلاء بأدوار", "engineering"),
    ("microsoft/autogen", "AutoGen", "Python", "MIT", "permissive", "ai-agents", "تنسيق عدة وكلاء", "engineering"),
    ("openai/openai-agents-python", "OpenAI Agents SDK", "Python", "MIT", "permissive", "ai-agents", "وكلاء مع أدوات", "engineering"),
    # design foundation
    ("tailwindlabs/tailwindcss", "Tailwind CSS", "CSS", "MIT", "permissive", "design-system", "أساس التنسيق", "design"),
    ("radix-ui/primitives", "Radix Primitives", "React", "MIT", "permissive", "design-system", "مكوّنات وصولية", "design"),
    ("framer/motion", "Motion", "TS", "MIT", "permissive", "design-system", "حركة واجهات", "design"),
    # flagged: usable to learn from, not to resell
    ("n8n-io/n8n", "n8n", "TS", "Sustainable Use", "restricted", "automation", "أتمتة سير العمل — ترخيص غير مفتوح للبيع", "engineering"),
    ("frappe/erpnext", "ERPNext", "Python", "GPL-3.0", "copyleft", "erp", "ERP كامل — GPL: للاستخدام الداخلي فقط", "erp"),
    ("odoo/odoo", "Odoo", "Python", "LGPL-3.0", "copyleft", "erp", "ERP — LGPL: احذر التوزيع", "erp"),
    ("twentyhq/twenty", "Twenty", "TS", "AGPL-3.0", "copyleft", "crm", "CRM حديث — AGPL", "crm"),
    ("calcom/cal.com", "Cal.com", "TS", "AGPL-3.0", "copyleft", "booking", "حجز مواعيد — AGPL", "product"),
]

CUSTOM = {
    "store": "بدّل الكتالوج بمنتجات العميل، اربط الدفع المحلي (باي موب/فوري)، واختبر السلة على 390px.",
    "pos": "اضبط الضريبة والطباعة الحرارية، وأضف أصناف العميل من CSV.",
    "erp": "ابدأ بالدورة الأساسية (شراء→مخزون→بيع)، واحذف الوحدات غير المستخدمة.",
    "crm": "اضبط مراحل البيع الخمس وأضف حقول العميل المصرية (واتساب).",
    "invoices": "أضف بيانات الشركة والضريبة وعملة EGP، وصدّر PDF عربي.",
    "finance": "امسح بيانات العرض التجريبية قبل التسليم.",
    "admin": "استبدل البيانات التجريبية بـAPI العميل، وأضف صلاحيات بالأدوار.",
    "saas": "أعد تسمية الكيانات، واضبط خطة الدفع، واحذف صفحة التسعير التجريبية.",
    "landing": "أعد كتابة النصوص بالعربية، واستبدل الصور بـSVG inline.",
    "docs": "أنشئ مساحة العميل وأضف صلاحيات القراءة.",
    "editor": "أضف أدوات الحفظ التلقائي وربط D1.",
    "mobile": "شغّل Capacitor، أضف أيقونة/سبلاش بهوية العميل، وابنِ APK عبر GitHub Actions.",
    "pwa": "أضف manifest وأيقونات وسياسة تخزين مؤقت، ثم Lighthouse ≥ 95.",
    "ai-agents": "اضبط الأدوار والمفاتيح (BYOK)، وسجّل كل خطوة في التدقيق.",
    "design-system": "حوّل الرموز إلى #FF6A00/#0b0b0b وRTL، وابنِ مكتبة مكوّنات Egytronic.",
    "automation": "استخدمه مرجعاً فقط — لا تنسخ كوده لمنتج مبيع.",
    "booking": "أضف تقويم العمل والتذكيرات عبر واتساب.",
}

def q(sql, params=None):
    body = {"sql": sql, "params": params} if params else {"sql": sql}
    req = urllib.request.Request(
        f"https://api.cloudflare.com/client/v4/accounts/{ACCT}/d1/database/{DB}/query",
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {TOKEN}", "content-type": "application/json"},
    )
    return json.load(urllib.request.urlopen(req))

added = skipped = 0
for repo, name, stack, lic, cls, cat, use, dept in T:
    existing = q("select id from os_templates where repo=?", [repo])
    if existing.get("result", [{}])[0].get("results"):
        skipped += 1
        continue
    q(
        """insert into os_templates (id, name, repo, url, stars, stack, license, license_class, category, use_case,
        description, department, customization, verified, fetched_at, created_at)
        values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))""",
        [f"tpl_{repo.replace('/', '-').lower()}", name, repo, f"https://github.com/{repo}", 0, stack, lic, cls,
         cat, use, f"{name} — {use}", dept, CUSTOM.get(cat, "خصّص الهوية والمحتوى قبل التسليم."), 0],
    )
    added += 1

count = q("select count(*) n from os_templates").get("result")[0]["results"][0]["n"]
safe = q("select count(*) n from os_templates where license_class='permissive'").get("result")[0]["results"][0]["n"]
print(f"added={added} skipped={skipped} total={count} permissive={safe}")
