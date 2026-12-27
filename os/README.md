# Egytronic OS

نظام تشغيل الشركة على الستاك المجاني: **Cloudflare Pages + Pages Functions + D1 + Cron Triggers + GitHub Actions**.
ممنوع Docker، وممنوع أي خدمة تحتاج كارت. الواجهة عربي أولاً (RTL) بهوية Egytronic: برتقالي `#FF6A00` على أسود `#000000`.

- Live: https://egytronic-os.pages.dev
- API: https://egytronic-os.pages.dev/api/health
- المرجع: نسخة من ميزات [Kortix CompanyOS](https://github.com/kortix-ai/CompanyOS) على هذا الستاك.

---

## 1) الميزات المنقولة من CompanyOS

| CompanyOS | هنا |
|---|---|
| My Kortix (router) | `POST /api/chat` + شاشة Chat — يوجّه الطلب لوكيل ويكتب Outcome ومهام |
| Agents | `os_agents` + `/agents` — 17 وكيلاً، برومبت/موديل/أدوات/صلاحيات/مهارات |
| Skills | `os_skills` + `/skills` — 13 مهارة Markdown تُحمَّل في كل جلسة |
| Drive / Memory | `os_memory` + `/api/memory` + تصدير Markdown إلى git/Drive(gasBase) |
| Connectors (MCP/HTTP) | `os_connectors` + `/connectors` — كل موصّل له `risk` وسياسة |
| Sessions | `os_sessions` + `/sessions` — كل جلسة = job على GitHub Actions |
| Triggers | `os_triggers` + Cloudflare Cron → `/api/cron/tick` |
| Swarms | `os_swarms` + `/swarms` — هدف واحد يُوزّع على عدة وكلاء بالتوازي |
| Outcomes + Verifier | `os_outcomes` + `/outcomes` — وكيل مستقل يتحقق قبل الإغلاق |
| Approvals + Audit + RBAC | `os_approvals` + `os_audit` + مفتاح OS وصلاحيات لكل وكيل |
| BYOK Models | `os_providers` + `/api/models?probe=1` — Gemini → OpenRouter(:free) → Pollinations → Workers AI |
| Company-as-code | `GET /api/config` يعيد مستنداً بشكل `kortix.yaml` + JSON |
| UI (chat/agents/tasks/sessions/audit/settings) | `os/web` — React + Vite، RTL، هوية Egytronic |

## 2) وضع العمل

```
Intake → Triage → Outcome + Definition of Done → Tasks → Sessions (GitHub Actions)
      → Verifier → Approvals → Deliver + Invoice → Audit → Memory/Skills (learn)
```

- `POST /api/chat` يكتب Outcome ومعايير نجاح، ثم مهام، ثم يفتح جلسات.
- كل جلسة تُرسل عبر `repository_dispatch` إلى `.github/workflows/os-agent.yml`.
- الوكيل ينفّذ على الـrunner (Python stdlib) ويعيد النتيجة إلى `POST /api/callback`.
- الـcallback يحدّث الجلسة والمهمة، يكتب الذاكرة، ويرفع Approval إذا لزم.
- Cloudflare Cron كل 15 دقيقة يفتح `/api/cron/tick` لتشغيل المشغّلات المستحقة وطابور المهام.

## 3) الهيكل

```
os/
  schema.sql              # جداول os_* (D1)
  seed.sql                # مولّد بـscripts/seed.py — الوكلاء/المهارات/الموصّلات/المشغّلات
  catalog.sql             # مولّد بـscripts/build_catalog.py — القوالب/المنتجات
  data/catalog.json       # كتالوج موثّق من GitHub API (نجوم/ترخيص/وصف)
  functions/
    api/[[path]].ts       # راوتر API واحد
    _lib/{http,auth,db,llm,github}.ts
    _lib/handlers/{system,agents,work,chat,catalog}.ts
  web/                    # React + Vite (RTL)
  agents/runner.py        # وكيل GitHub Actions
  cron-worker/            # Worker بـCron Trigger
  scripts/{seed.py,build_catalog.py}
  wrangler.toml           # مشروع Pages egytronic-os + D1 + AI
```

## 4) النشر

```bash
cd os
npx wrangler d1 execute egytronic-contact --remote --file=schema.sql
python3 scripts/seed.py && npx wrangler d1 execute egytronic-contact --remote --file=seed.sql
GITHUB_TOKEN=... python3 scripts/build_catalog.py
npx wrangler d1 execute egytronic-contact --remote --file=catalog.sql
cd web && npm ci && npm run build && cd ..
npx wrangler pages deploy dist --project-name egytronic-os --branch main
```

Cron worker:

```bash
cd os/cron-worker
npx wrangler deploy
npx wrangler secret put CRON_SECRET
```

## 5) الأسرار

كل الأسرار في Cloudflare فقط، بـ`wrangler pages secret put`، ولا تُكتب في git أبداً:

| Secret | الاستخدام |
|---|---|
| `OS_KEY` | مفتاح الدخول للواجهة والـAPI (يُحفظ في المتصفح فقط) |
| `CRON_SECRET` | مصادقة `/api/cron/tick` (يحمله cron worker) |
| `GITHUB_TOKEN` | `repository_dispatch` إلى Actions |
| `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `POLLINATIONS_API_KEY` | سلسلة الموديلات المجانية |

**لا توجد أسرار في GitHub.** كل جلسة تحصل على `run_token` عشوائي (128 بت) يُخزَّن في
`os_sessions.run_token` ويُرسل مع الـdispatch. الـrunner يستخدمه فقط لـ:

- `POST /api/llm` — إكمال الموديل على السيرفر (المفاتيح لا تخرج من Cloudflare).
- `POST /api/callback` — إرجاع النتيجة، ومرفوض لو الـtoken لا يطابق الجلسة.

وباقي سياق التشغيل (prompt الوكيل، مهاراته، المهمة) يسافر داخل `client_payload`.
الـtoken ينتهي عملياً بانتهاء الجلسة، وأثره محدود بجلسة واحدة.

**بدّل كل المفاتيح بعد التجربة** (هي مكشوفة في محادثة الإنشاء).

## 6) كتالوج القوالب

`scripts/build_catalog.py` يتحقق من كل مستودع عبر GitHub API (نجوم، لغة، SPDX licence) ويصنّف:

- `permissive` (MIT/Apache/BSD/ISC/MPL) → **منتج قابل للبيع** (`os_products.status='ready'`).
- `restricted` (GPL/AGPL/OSL/BUSL/Elastic) → مرجع فقط، لا يُباع.
- `unverified` (لا يوجد ملف ترخيص واضح) → يجب فحصه قبل الاستخدام.

كل قالب يحمل خطوات تخصيص/براندينج ينفّذها القسم المسؤول.

## 7) قيود معروفة

- حساب Cloudflare على حد 10 قواعد D1، لذا OS يشارك قاعدة `egytronic-contact` بجداول `os_*`.
- R2 يحتاج طريقة دفع حتى في الطبقة المجانية → الذاكرة في D1 + تصدير git/Drive.
- Gemini قد يكون بطيئاً/محجوباً من بعض الشبكات؛ يوجد circuit breaker (5 دقائق) وسلسلة بديلة.
- Workers AI عبر binding `AI` في Pages؛ والموديل الافتراضي `@cf/openai/gpt-oss-120b`.
- Pollinations المجاني يحدّ 100 رد/يوم لكل شبكة، وCloudflare تشترك في نفس الشبكة → 402 عند الاستهلاك.
- حساب Workers على الطبقة المجانية مسموح له 5 cron triggers فقط، وكلها مستخدمة؛ لذلك
  `os-tick.yml` يوقظ الـcron worker كل 15 دقيقة عبر HTTP بدل الـschedule الأصلي.
- حد D1 هو 10 قواعد لكل حساب، والـOS يشارك قاعدة `egytronic-contact`.
