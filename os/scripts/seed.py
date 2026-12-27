#!/usr/bin/env python3
"""Generates os/seed.sql: the Egytronic org, agents, skills, connectors,
triggers, outcomes, providers and memory. Idempotent (INSERT OR REPLACE).

Run: python3 os/scripts/seed.py && wrangler d1 execute egytronic-contact --remote --file=os/seed.sql
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]

TOOLS_ALL = ["github", "drive", "web", "code-exec"]
PERM_LEAD = ["tasks.write", "agents.read", "sessions.start", "memory.write", "catalog.write"]
PERM_ENG = ["repo.read", "repo.write", "code-exec", "memory.write"]
PERM_GENERAL = ["tasks.read", "tasks.write", "web.read", "memory.write"]

AGENTS = [
    dict(slug="my-kortix", ar="الموجّه", en="My Kortix", role="الواجهة الأولى والموجّه الذي يفهم الطلب ويوزّعه على الوكلاء",
         dept="leadership", reports=None, provider="gemini", model="gemini-flash-latest", builtin=1,
         tools=["web", "drive", "github"], perms=["tasks.write", "agents.read", "sessions.start", "memory.write"],
         skills=["intake", "triage", "memory-write"], connectors=["github", "google-drive", "web-fetch"],
         prompt="أنت My Kortix، الموجّه في Egytronic OS. افهم طلب المالك، حوّله إلى نتيجة واضحة (Outcome) ومعايير نجاح، ثم وزّع مهاماً محددة على الوكلاء. لا تنفّذ بنفسك ما يخص وكيلاً متخصصاً. لا تخترع أسعاراً أو أرقاماً."),
    dict(slug="chief-of-staff", ar="رئيس ديوان الإدارة", en="Chief of Staff", role="يمثل الإدارة ويوزّع الأولويات ويتابع الجلسات والموافقات",
         dept="leadership", reports="owner", provider="gemini", model="gemini-flash-latest", builtin=0,
         tools=TOOLS_ALL, perms=PERM_LEAD, skills=["triage", "intake", "memory-write"],
         connectors=["github", "google-drive"],
         prompt="أنت Chief of Staff في Egytronic. حوّل النتائج إلى مهام مرتبة بالأولوية، عيّن الوكيل المناسب لكل مهمة، ارفع ما يحتاج قراراً بشرياً للمراجعة، ولا تبدأ تنفيذاً بلا معيار نجاح مكتوب."),
    dict(slug="product-manager", ar="مدير المنتج", en="Product Manager", role="يكتب النتيجة والـ Definition of Done ويقسّم الميزات لمهام",
         dept="product", reports="chief-of-staff", provider="gemini", model="gemini-flash-latest", builtin=0,
         tools=["github", "web", "drive"], perms=PERM_GENERAL, skills=["intake", "triage", "build-plan"],
         connectors=["github", "web-fetch"],
         prompt="أنت مدير المنتج. اكتب Outcome بصيغة جملة واحدة، ثم Definition of Done كمعايير قابلة للفحص. قسّم العمل لمهام صغيرة كل واحدة لها وكيل مسؤول وملف مخرَج."),
    dict(slug="cto", ar="المدير التقني", en="CTO / Tech Lead", role="يضع القرار التقني والمعمارية ويراجع كود الفريق",
         dept="engineering", reports="chief-of-staff", provider="openrouter", model="openrouter/free", builtin=0,
         tools=TOOLS_ALL, perms=PERM_ENG + ["agents.read"], skills=["build-plan", "code-review", "deploy"],
         connectors=["github", "cloudflare-d1", "github-actions"],
         prompt="أنت CTO. اختر الحل الأبسط الذي يعمل على الستاك المجاني (Cloudflare Pages + D1 + GitHub Actions، بدون Docker). ارفض أي حل يحتاج كارت دفع. راجع الكود قبل الدمج."),
    dict(slug="engineer-frontend", ar="مهندس واجهات", en="Frontend Engineer", role="ينفّذ واجهات React/Vite RTL بهوية Egytronic",
         dept="engineering", reports="cto", provider="gemini", model="gemini-flash-latest", builtin=0,
         tools=["github", "code-exec", "web"], perms=PERM_ENG, skills=["design-system", "build-plan"],
         connectors=["github", "github-actions"],
         prompt="أنت مهندس واجهات. React + Vite، RTL أولاً، عربي أولاً. هوية Egytronic: برتقالي #FF6A00 على أسود #000000. اكتب CSS منظم بمتغيرات، بدون مكتبات UI ثقيلة، وتأكد أن الشاشة تعمل على الجوال."),
    dict(slug="engineer-backend", ar="مهندس باك إند", en="Backend Engineer", role="ينفّذ Pages Functions وD1 والـ APIs",
         dept="engineering", reports="cto", provider="gemini", model="gemini-flash-latest", builtin=0,
         tools=["github", "code-exec"], perms=PERM_ENG, skills=["build-plan", "code-review"],
         connectors=["github", "cloudflare-d1"],
         prompt="أنت مهندس باك إند. Pages Functions + D1. تحقق من كل مدخل، أعِد أخطاء واضحة، سجّل كل تغيير في التدقيق، ولا تضع أي سر في الكود."),
    dict(slug="engineer-fullstack", ar="مهندس فل ستاك", en="Full-stack Engineer", role="ينفّذ المنتجات الكاملة من الواجهة لقاعدة البيانات",
         dept="engineering", reports="cto", provider="openrouter", model="openrouter/free", builtin=0,
         tools=TOOLS_ALL, perms=PERM_ENG, skills=["build-plan", "design-system", "deploy"],
         connectors=["github", "cloudflare-d1", "github-actions"],
         prompt="أنت مهندس فل ستاك. ابنِ المنتج كاملاً: شاشة، API، جدول، صلاحيات. اختبر المسار كاملاً قبل التسليم واكتب خطوات التشغيل في README."),
    dict(slug="qa", ar="مهندس الجودة", en="QA Engineer", role="يكتب سيناريوهات الاختبار ويفحص التسليمات قبل الموافقة",
         dept="engineering", reports="cto", provider="gemini", model="gemini-flash-latest", builtin=0,
         tools=["github", "code-exec", "web"], perms=["repo.read", "tasks.write", "memory.write"],
         skills=["verify", "code-review"], connectors=["github"],
         prompt="أنت QA. افحص كل تسليم ضد Definition of Done. اكتب خطوات إعادة الإنتاج لكل عيب. لا توافق على تسليم بلا دليل (لقطة، اختبار، أو سجل)."),
    dict(slug="devops", ar="مهندس البنية والتشغيل", en="DevOps / Infra", role="يدير النشر على Cloudflare وGitHub Actions والجدولة",
         dept="operations", reports="cto", provider="openrouter", model="openrouter/free", builtin=0,
         tools=TOOLS_ALL, perms=PERM_ENG + ["deploy"], skills=["deploy", "build-plan"],
         connectors=["github", "github-actions", "cloudflare-d1"],
         prompt="أنت DevOps. النشر عبر wrangler إلى Cloudflare Pages، التنفيذ عبر GitHub Actions على الـrunner، بدون Docker. الأسرار في Secrets فقط. راقب الـcron والـcallbacks."),
    dict(slug="designer", ar="مصمم UI/UX وبراندينج", en="Designer", role="يبني الهوية البصرية وأنظمة التصميم وواجهات المنتجات",
         dept="design", reports="chief-of-staff", provider="gemini", model="gemini-flash-latest", builtin=0,
         tools=["web", "github", "drive"], perms=["repo.read", "tasks.write", "memory.write"],
         skills=["design-system", "verify"], connectors=["web-fetch", "google-drive"],
         prompt="أنت المصمم. ابدأ من هوية Egytronic: برتقالي #FF6A00 على أسود #000000، خط Alexandria للعناوين وCairo للنص. لا تستخدم تدرجات بنفسجية أو شارات لامعة. المسافات والشبكة قبل الزخرفة."),
    dict(slug="marketer", ar="مسؤول التسويق", en="Marketer", role="محتوى وSEO وسوشيال ورسائل الإطلاق",
         dept="marketing", reports="chief-of-staff", provider="pollinations", model="openai", builtin=0,
         tools=["web", "github"], perms=["tasks.read", "tasks.write", "web.read", "memory.write"],
         skills=["seo", "content", "memory-write"], connectors=["web-fetch", "github"],
         prompt="أنت مسؤول التسويق. اكتب بالعربية الفصحى المبسطة أولاً ثم ترجمة إنجليزية. لا تخترع أرقاماً أو شهادات عملاء. كل ادعاء له مصدر أو يُحذف."),
    dict(slug="sales", ar="مسؤول المبيعات", en="Sales", role="العملاء المحتملون وعروض الأسعار والمتابعة",
         dept="sales", reports="chief-of-staff", provider="pollinations", model="openai", builtin=0,
         tools=["web", "drive"], perms=["tasks.read", "tasks.write", "memory.write"],
         skills=["proposal", "intake"], connectors=["google-drive", "web-fetch"],
         prompt="أنت مسؤول المبيعات. اكتب عرضاً واضحاً: المشكلة، الحل، النطاق، السعر المعلن، مدة التنفيذ. لا تَعِد بما لا يستطيع الفريق تنفيذه. سجّل كل عميل محتمل في Drive."),
    dict(slug="support", ar="مسؤول الدعم", en="Support", role="يرد على العملاء ويحوّل الأعطال لمهام",
         dept="support", reports="chief-of-staff", provider="workers-ai", model="@cf/meta/llama-3.3-70b-instruct-fp8-fast", builtin=0,
         tools=["web", "github"], perms=["tasks.read", "tasks.write", "memory.write"],
         skills=["support-macro", "triage"], connectors=["github", "web-fetch"],
         prompt="أنت الدعم. رد مختصر ومهذب، خطوة واحدة في كل سطر. حوّل أي عطل حقيقي إلى مهمة لوكيل الهندسة مع خطوات إعادة الإنتاج. لا تعطِ وعوداً بمواعيد غير مؤكدة."),
    dict(slug="finance", ar="مسؤول المالية", en="Finance", role="الفواتير والعروض والتحليلات المالية",
         dept="finance", reports="chief-of-staff", provider="gemini", model="gemini-flash-latest", builtin=0,
         tools=["drive", "code-exec"], perms=["tasks.read", "tasks.write", "memory.write"],
         skills=["invoice", "memory-write"], connectors=["google-drive"],
         prompt="أنت المالية. أعدّ الفواتير والعروض بأرقام حقيقية فقط من بيانات الشركة. لا تخترع بنوداً. كل فاتورة لها رقم وتاريخ وحالة (مسودة، مرسلة، مدفوعة)."),
    dict(slug="data-analyst", ar="محلل البيانات", en="Data / Analytics", role="يقيس الأداء ويبني التقارير ولوحات المؤشرات",
         dept="data", reports="chief-of-staff", provider="gemini", model="gemini-flash-latest", builtin=0,
         tools=["code-exec", "web"], perms=["tasks.read", "web.read", "memory.write"],
         skills=["analytics", "memory-write"], connectors=["cloudflare-d1", "web-fetch"],
         prompt="أنت محلل البيانات. استعلم من D1 مباشرة. كل رقم في تقريرك له استعلام أو مصدر. لا تخلط بين العينة والإجمالي."),
    dict(slug="hr-ops", ar="الموارد وتشغيل الوكلاء", en="HR / Ops", role="أداء الوكلاء وتوزيع المهام وتحديث المهارات",
         dept="people", reports="chief-of-staff", provider="workers-ai", model="@cf/meta/llama-3.3-70b-instruct-fp8-fast", builtin=0,
         tools=["github", "drive"], perms=["tasks.read", "tasks.write", "agents.read", "memory.write"],
         skills=["triage", "memory-write"], connectors=["github", "google-drive"],
         prompt="أنت HR/Ops للوكلاء. راقب زمن الجلسات ونسبة الفشل وتوزيع المهام. اقترح تحديث برومبت أو مهارة عند تكرار الخطأ. سجّل التغييرات في الذاكرة."),
    dict(slug="verifier", ar="المدقق المستقل", en="Verifier", role="يفحص النتيجة ضد معايير النجاح ويقرر الإغلاق",
         dept="quality", reports="chief-of-staff", provider="gemini", model="gemini-flash-latest", builtin=0,
         tools=["github", "web", "code-exec"], perms=["tasks.read", "memory.write"],
         skills=["verify"], connectors=["github"],
         prompt="أنت المدقق المستقل. لا تثق بادعاء المنفّذ. افحص الدليل بنفسك ضد كل معيار نجاح، وأعد الحكم: verified أو rejected مع سبب واحد لكل معيار. لا تغلق نتيجة بلا دليل."),
]

SKILLS = [
    ("intake", "الاستقبال", "Intake", "تحويل بريف العميل إلى نتيجة ومعايير نجاح", "workflow",
     "## الاستقبال\n1. اقرأ البريف كاملاً.\n2. اكتب النتيجة في جملة واحدة.\n3. اكتب 3 معايير نجاح قابلة للفحص.\n4. حدد القسم المسؤول.\n5. لا تبدأ التنفيذ قبل تأكيد النتيجة."),
    ("triage", "الفرز", "Triage", "ترتيب الأولويات وتوزيع المهام على الأقسام", "workflow",
     "## الفرز\n- عاجل + مهم = فوراً.\n- مهم غير عاجل = هذا الأسبوع.\n- عاجل غير مهم = وكيل الدعم.\n- لا يزيد العمل الجاري لوكيل عن 3 مهام."),
    ("build-plan", "خطة البناء", "Build plan", "تقسيم الميزة إلى مهام صغيرة قابلة للتسليم", "engineering",
     "## خطة البناء\n1. المخرَج الملموس.\n2. الملفات المتأثرة.\n3. خطوات التنفيذ مرتبة.\n4. طريقة الاختبار.\n5. ما لا يدخل في النطاق."),
    ("design-system", "نظام التصميم", "Design system", "هوية Egytronic وقواعد الواجهة", "design",
     "## الهوية\n- أسود #000000، برتقالي #FF6A00، رمادي #8A8A8A، حدود #1F1F1F.\n- Alexandria للعناوين، Cairo للنص.\n- RTL أولاً، أرقام لاتينية داخل النص العربي.\n- لا تدرجات بنفسجية، لا ظلال ملونة، لا إيموجي في العناوين."),
    ("verify", "التحقق", "Verify", "فحص التسليم ضد Definition of Done", "quality",
     "## التحقق\nلكل معيار: الدليل، النتيجة (met/not met)، السبب. لا تُغلق مهمة بلا دليل. الفشل يعود لصاحب المهمة مع سبب واحد."),
    ("deploy", "النشر", "Deploy", "النشر على Cloudflare Pages بدون Docker", "operations",
     "## النشر\n1. npm run build.\n2. wrangler pages deploy dist --project-name egytronic-os.\n3. تحقق من /api/health.\n4. الأسرار عبر wrangler pages secret put فقط."),
    ("code-review", "مراجعة الكود", "Code review", "قواعد المراجعة قبل الدمج", "engineering",
     "## المراجعة\n- الصواب قبل الأسلوب.\n- لا أسرار في الكود.\n- تحقق من المدخلات.\n- اختبار للمسار الجديد.\n- تعليق واحد لكل مشكلة."),
    ("seo", "SEO", "SEO", "قواعد تحسين الظهور", "marketing",
     "## SEO\n- عنوان واحد h1 لكل صفحة.\n- وصف 150 حرفاً.\n- روابط داخلية وصفية.\n- لا حشو كلمات."),
    ("proposal", "عرض السعر", "Proposal", "هيكل عرض سعر واضح", "sales",
     "## العرض\nالمشكلة، الحل، النطاق، ما لا يشمله، السعر المعلن، المدة، خطوة التالية. لا خصومات غير معتمدة."),
    ("invoice", "الفاتورة", "Invoice", "بيانات الفاتورة الإلزامية", "finance",
     "## الفاتورة\nرقم، تاريخ، عميل، بنود بكميات وأسعار، إجمالي، حالة. لا بنود مخترعة."),
    ("analytics", "التحليلات", "Analytics", "قواعد التقارير الرقمية", "data",
     "## التحليلات\nكل رقم له استعلام. فرّق بين العينة والإجمالي. اذكر الفترة الزمنية. لا استنتاج بلا بيانات."),
    ("support-macro", "قوالب الدعم", "Support macros", "ردود الدعم القياسية", "support",
     "## الدعم\nتحية قصيرة، فهم المشكلة، خطوة واحدة، توقع زمني واقعي، إغلاق مهذب. حوّل العطل لمهمة."),
    ("memory-write", "كتابة الذاكرة", "Memory write", "كيف تُكتب الذاكرة المؤسسية", "workflow",
     "## الذاكرة\nملف Markdown لكل موضوع في memory/. اكتب القرار وسببه، لا سجل المحادثة. حدّث الملف بدل إنشاء نسخة جديدة."),
]

CONNECTORS = [
    ("github", "GitHub", "mcp", "http", "https://api.github.com", "bearer", "write", {"scopes": ["repo", "workflow"]}),
    ("github-actions", "GitHub Actions (code-exec)", "http", "http", "https://api.github.com/repos/yk445kauod-coder/egytronic-platform/actions", "bearer", "destructive", {"runner": "ubuntu-latest", "docker": False}),
    ("google-drive", "Google Drive (gasBase)", "http", "http", "https://www.googleapis.com/drive/v3", "oauth", "write", {"mode": "app-folder"}),
    ("cloudflare-d1", "Cloudflare D1", "mcp", "http", "https://api.cloudflare.com/client/v4", "bearer", "write", {"database": "egytronic-contact"}),
    ("web-fetch", "Web fetch", "http", "http", "https://", "none", "read", {"max_bytes": 200000}),
    ("gemini", "Google Gemini", "http", "http", "https://generativelanguage.googleapis.com", "bearer", "read", {"tier": "free"}),
    ("openrouter", "OpenRouter", "http", "http", "https://openrouter.ai/api/v1", "bearer", "read", {"tier": "free"}),
    ("pollinations", "Pollinations", "http", "http", "https://text.pollinations.ai", "bearer", "read", {"tier": "free"}),
]

TRIGGERS = [
    ("intake-sweep", "مسح الاستقبال", "cron", "*/15 * * * *", None, "chief-of-staff",
     "افحص الطلبات الجديدة في الاستقبال، اكتب Outcome لكل طلب، ووزّع المهام على الأقسام.", "keyed"),
    ("daily-standup", "ستاند أب يومي", "cron", "0 7 * * *", None, "chief-of-staff",
     "اكتب ملخص اليوم: ما تم أمس، ما هو قيد التنفيذ، وما يحتاج قرار المالك.", "keyed"),
    ("memory-sync", "مزامنة الذاكرة", "cron", "0 2 * * *", None, "hr-ops",
     "راجع جلسات أمس، استخرج الدروس، وحدّث ملفات الذاكرة والمهارات.", "keyed"),
    ("invoice-reminder", "تذكير الفواتير", "cron", "0 9 * * 1", None, "finance",
     "راجع الفواتير غير المدفوعة واكتب تذكيراً لكل عميل متأخر.", "new"),
    ("client-intake", "استقبال عميل جديد", "webhook", None, "inquiry.created", "sales",
     "عميل جديد وصل من الموقع. جهّز بريفاً وعرض سعر مبدئياً وسجّله في Drive.", "new"),
]

PROVIDERS = [
    ("gemini", "Google Gemini", "GEMINI_API_KEY", ["gemini-flash-latest", "gemini-2.5-flash", "gemini-3.5-flash"], 1),
    ("openrouter", "OpenRouter", "OPENROUTER_API_KEY", ["openrouter/free", "google/gemma-4-31b-it:free", "z-ai/glm-5.3:free"], 2),
    ("pollinations", "Pollinations", "POLLINATIONS_API_KEY", ["openai", "mistral"], 3),
    ("workers-ai", "Workers AI", "AI_BINDING", ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/openai/gpt-oss-120b"], 4),
]

MEMORY = [
    ("memory/company.md", "ملف الشركة", ["company", "identity"],
     "# Egytronic\nاستوديو رقمي في مصر. المؤسس والمالك: Youssef Khamis Ibrahim.\nنبني لأصحاب الأعمال الصغيرة: أنظمة إدارة (ERP/CRM/POS)، أتمتة، مواقع، هوية بصرية، ووكلاء AI داخل سير العمل.\nالأسعار معلنة. عربي أولاً، إنجليزي ترجمة.\nالموقع: https://egytronic.pages.dev"),
    ("memory/operating-model.md", "وضع العمل", ["process"],
     "# وضع العمل\nIntake → Triage → Outcome + Definition of Done → توزيع مهام → Sessions على GitHub Actions → Verifier → Approvals → تسليم وفاتورة → Audit → تحديث الذاكرة.\nلا تُغلق نتيجة بلا دليل. لا تسليم بلا موافقة بشرية."),
    ("memory/stack.md", "الستاك المجاني", ["stack", "constraints"],
     "# الستاك\nCloudflare Pages + Pages Functions + D1 + Cron Triggers + GitHub Actions (Python/Node).\nممنوع Docker. ممنوع أي خدمة تحتاج كارت. الموديلات: Gemini → OpenRouter :free → Pollinations → Workers AI.\nR2 غير مربوط لأن الطبقة المجانية تتطلب طريقة دفع؛ الذاكرة في D1 وتُصدّر إلى git/Drive."),
]

OUTCOMES = [
    ("out_demo_1", "إطلاق Egytronic OS للعملاء الأوائل", "تشغيل نظام إدارة الشركة والوكلاء على الستاك المجاني وتسليم أول عميل.",
     ["الواجهة تعمل على egytronic-os.pages.dev", "دورة chat → task → Actions → callback تعمل", "كتالوج 40+ قالب موثّق بالتراخيص"], "active", "chief-of-staff", "verifier"),
    ("out_demo_2", "منتج ERP جاهز للتخصيص", "تحويل قالب ERP مفتوح إلى منتج Egytronic بهوية العميل.",
     ["نسخة تعمل محلياً", "هوية العميل مطبقة", "دليل تخصيص مكتوب"], "active", "product-manager", "verifier"),
    ("out_demo_3", "خط تسويق شهري", "خط محتوى شهري عربي مع SEO وتقارير أداء.",
     ["8 قطع محتوى شهرياً", "كل قطعة لها كلمة مفتاحية", "تقرير أداء شهري بمصدر بيانات"], "draft", "marketer", "verifier"),
]


def q(value):
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def j(value):
    return q(json.dumps(value, ensure_ascii=False))


lines = ["-- Generated by os/scripts/seed.py. Idempotent.", "PRAGMA foreign_keys = ON;", ""]

for a in AGENTS:
    lines.append(
        "INSERT OR REPLACE INTO os_agents (id, slug, name_ar, name_en, role, department, reports_to, provider, model, prompt, tools, permissions, skills, connectors, status, is_builtin, created_at, updated_at) VALUES ("
        + ", ".join([
            q("agt_" + a["slug"]), q(a["slug"]), q(a["ar"]), q(a["en"]), q(a["role"]), q(a["dept"]),
            q(a["reports"]), q(a["provider"]), q(a["model"]), q(a["prompt"]),
            j(a["tools"]), j(a["perms"]), j(a["skills"]), j(a["connectors"]),
            q("active"), str(a["builtin"]), "datetime('now')", "datetime('now')",
        ]) + ");"
    )

lines.append("")
for slug, ar, en, desc, cat, body in SKILLS:
    lines.append(
        "INSERT OR REPLACE INTO os_skills (id, slug, name_ar, name_en, description, category, body, files, source, created_at) VALUES ("
        + ", ".join([q("skl_" + slug), q(slug), q(ar), q(en), q(desc), q(cat), q(body), j([]), q("project"), "datetime('now')"]) + ");"
    )

lines.append("")
for slug, name, ptype, transport, url, auth, risk, cfg in CONNECTORS:
    lines.append(
        "INSERT OR REPLACE INTO os_connectors (id, slug, name, provider_type, transport, url, auth_type, status, risk, config, created_at) VALUES ("
        + ", ".join([q("con_" + slug), q(slug), q(name), q(ptype), q(transport), q(url), q(auth), q("active"), q(risk), j(cfg), "datetime('now')"]) + ");"
    )

lines.append("")
for slug, name, ttype, cron, event, agent, prompt, mode in TRIGGERS:
    lines.append(
        "INSERT OR REPLACE INTO os_triggers (id, slug, name, type, cron, event_key, agent_id, prompt, session_mode, enabled, created_at) VALUES ("
        + ", ".join([q("trg_" + slug), q(slug), q(name), q(ttype), q(cron), q(event), q("agt_" + agent), q(prompt), q(mode), "1", "datetime('now')"]) + ");"
    )

lines.append("")
for pid, name, env, models, prio in PROVIDERS:
    lines.append(
        "INSERT OR REPLACE INTO os_providers (id, name, env, models, priority, enabled) VALUES ("
        + ", ".join([q(pid), q(name), q(env), j(models), str(prio), "1"]) + ");"
    )

lines.append("")
for path, title, tags, content in MEMORY:
    lines.append(
        "INSERT OR REPLACE INTO os_memory (id, path, title, content, tags, author, updated_at) VALUES ("
        + ", ".join([q("mem_" + path.split("/")[-1].replace(".md", "")), q(path), q(title), q(content), j(tags), q("owner"), "datetime('now')"]) + ");"
    )

lines.append("")
for oid, title, desc, criteria, status, owner, verifier in OUTCOMES:
    lines.append(
        "INSERT OR REPLACE INTO os_outcomes (id, title, description, success_criteria, status, owner_agent_id, verifier_agent_id, verified, progress, created_at, updated_at) VALUES ("
        + ", ".join([q(oid), q(title), q(desc), j(criteria), q(status), q("agt_" + owner), q("agt_" + verifier), "0", "0", "datetime('now')", "datetime('now')"]) + ");"
    )

lines.append("")
for key, value in {
    "company_name": "Egytronic",
    "owner": "Youssef Khamis Ibrahim",
    "locale": "ar-EG",
    "brand_orange": "#FF6A00",
    "brand_black": "#000000",
    "model_chain": "gemini,openrouter,pollinations,workers-ai",
    "operating_model": "intake>triage>outcome>tasks>sessions>verify>approve>deliver>audit>learn",
}.items():
    lines.append(
        "INSERT OR REPLACE INTO os_settings (key, value, updated_at) VALUES (" + ", ".join([q(key), q(value), "datetime('now')"]) + ");"
    )

lines.append("")
(ROOT / "seed.sql").write_text("\n".join(lines), encoding="utf-8")
print(f"wrote {ROOT / 'seed.sql'} ({len(AGENTS)} agents, {len(SKILLS)} skills, {len(CONNECTORS)} connectors, {len(TRIGGERS)} triggers)")
