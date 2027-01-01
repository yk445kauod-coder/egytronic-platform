# Egytronic OS — ما ينقصنا فعلًا

هذا الملف صادق لا تسويقي. كل سطر فيه: هل عندنا؟ لو لأ، إيه أصغر شغل يقلبه لـ"عندنا".

## 1) مقابل Claude Code

| قدرة | Claude Code | Egytronic OS | الحكم |
|---|---|---|---|
| مهارات (Skills) | `SKILL.md` تُحمَّل عند الحاجة | 44 مهارة في D1، أول 6 تُحقن في البرومبت | ✅ عندنا، لكن الحقن ثابت مش انتقاء ذكي |
| وكلاء فرعيون | subagents بمهام معزولة | builder + council + delegate/plan | 🟡 عندنا لكن بلا عزل سياق حقيقي |
| Hooks | pre/post tool, قابل للبرمجة | لا | ❌ ناقص |
| MCP | عملاء متعددون + OAuth | 5 سيرفرات stdio + 77 powerup | ✅ عندنا، أقل من ناحية OAuth |
| Checkpoints / rewind | تراجع لأي نقطة في الجلسة | لا (كل حدث في D1 لكن لا استرجاع) | ❌ ناقص — مهم |
| Plan mode | يخطّط قبل التنفيذ ويستأذن | أداة `plan` فقط | 🟡 جزئي |
| Sandbox | تنفيذ معزول | runner VM + deny-list + MCP/Landlock (powerup) | 🟡 مقبول، مش kernel-level لكل أمر |
| سياق طويل / compact | ضغط تلقائي للسياق | لا (سقف خطوات) | ❌ ناقص |
| Marketplace / plugins | نشر وتثبيت | لا | ❌ ناقص (powerup يغطيه جزئيًا) |
| تشغيل headless على CI | GitHub Action رسمي | `agent.yml` عندنا | ✅ |

**أقرب 3 مكاسب:** (1) checkpoints/rewind من `os_events`، (2) hooks بسيطة قبل/بعد كل أداة، (3) ضغط سياق عند تجاوز حد الرسائل.

## 2) مقابل Grok (بوت/وكيل xAI)

قوّته: بيانات لحظية من الويب وX + صوت + ردود سريعة. إحنا:

| قدرة | عندنا | ملاحظة |
|---|---|---|
| ويب لحظي | `http_get` + MCP fetch | لا X API (مدفوع) — بديل: RSS/search مجاني |
| صوت | `studio_tts`/`stt` في حزمة الموشن | غير موصول بالجلسات |
| سرعة رد | موديلات مجانية متغيرة | fallback 4 موديلات ✅ |

**الفجوة الحقيقية:** لا مصدر بيانات لحظي موثوق. الحل المجاني: RSS + `crawl4ai` + جدولة cron.

## 3) مقابل CompanyOS (Kortix)

| ميزة CompanyOS | عندنا |
|---|---|
| My Kortix router | ✅ |
| Agents / Skills | ✅ (44) |
| Drive/Memory markdown | ✅ git + D1 |
| Connectors | ✅ 12 (منها 4 MCP) |
| Sessions + events | ✅ (206+ حدث) |
| Triggers (cron/webhook) | ✅ cron، webhook عبر dispatch |
| Swarms | 🟡 delegate/plan، بلا تحديد توازٍ |
| Outcomes + Verifier | ✅ council 3 عدسات + بوابة آلية |
| Approvals + Audit + RBAC | ✅ approvals/audit، RBAC بسيط (مفتاح واحد) |
| BYOK models | ✅ 4 مزودين |
| Company-as-code | 🟡 prompt+skills في D1، لا ملف تعريف واحد مثل `kortix.yaml` |

**الفجوة الحقيقية:** غياب ملف تعريف شركة واحد قابل للقراءة والفرق (diff) — `company.yaml` يصف الأقسام والوكلاء والموديلات والصلاحيات والمهارات، ويُزرع في D1 بـ`apply`.

## 4) مقابل "company as code" و"metaverse"

- **company-as-code:** المفهوم = الشركة كلها ملفات في git (هيكل، سياسات، مهارات، تدفقات) + محرك يطبّقها. إحنا عندنا الأجزاء (skills/*, powerups/, agents/, scripts/) بدون **محرك تطبيق واحد**. مرجع قياسي: `Pirol-ai/company-as-code` (Apache-2.0).
- **metaverse/مكتب افتراضي:** `W17ant/Claude-Office` (MIT) و`JuniorXcoder/hermes-virtual-office` (MIT) و`eliautobot/my-virtual-office` (AGPL — تجنّبه للتسليم). إحنا عندنا `AgentOrb` + `SwarmBoard` + تدفق حي، مش مساحة مكانية. القيمة الحقيقية مش 3D — القيمة في **رؤية مين شغال على إيه الآن + أين تعطّل**. ده إحنا قربنا منه.

## 5) "Python as VM" بدون Docker

سؤالك صح: Docker مش لازم. ترتيب الخيارات المجانية:

| خيار | إيه هو | مجاني؟ | يصلح لإيه عندنا |
|---|---|---|---|
| **GitHub Actions runner** | VM كامل لكل job | ✅ | التنفيذ الأساسي (مستخدم الآن) |
| **Pyodide** (MPL-2.0) | CPython في WASM، بلا صلاحيات وبلا شبكة | ✅ | تشغيل كود الموديل غير الموثوق |
| **Cloudflare Python Workers** | Pyodide على Workers مع D1/R2 | ✅ (beta) | تنفيذ خفيف من داخل الـAPI |
| **Landlock** (`py-landlock` MIT، `TetiAI/hivebox` BSD) | عزل kernel لعملية غير root | ✅ | تحويط `run_shell` على الـrunner |
| **powerup sandbox** | Landlock + seccomp مدمج | ✅ | تشغيل powerup معزول |
| **microsandbox** (Apache-2.0) | microVM محلي | ✅ لكن يحتاج `/dev/kvm` | غير متاح على runners المستضافة |
| E2B / Daytona | sandboxes سحابية | جزئي/مدفوع | مرفوض (كارت) |

**الخلاصة:** عندنا "VM" بالفعل (الـrunner). الناقص هو **تنفيذ كود غير موثوق بلا VM** — وده Pyodide أو Landlock، مش Docker بديل.

## 6) ما تغيّر في هذه الجولة

| البند | قبل | بعد |
|---|---|---|
| تيرمينال الوكيل | `run_shell` فقط | `run_shell` (600s) + `pip_install` + `npm_install` + `npm_run` + `gh` + `which`، مع `$HOME` قابل للكتابة وpip/npm caches |
| GitHub CLI | غير متاح للوكيل | `gh pr/issue/run/workflow/repo/api/release/search` بمفتاح محدود على الـrunner |
| powerup | binary v0.4.0 (أقدم من الكتالوج) | **أُلغي الـbinary**؛ الكتالوج نفسه صار 77 مهارة (`pw-*`) في D1 + توزيع على الأقسام |
| company-as-code | أجزاء متفرقة | `company.toml` + `scripts/apply_company.py --plan/--apply` |
| metaverse / مكتب | orbs + swarm فقط | صفحة `/office`: 10 أقسام، 20 مكتب، من يعمل الآن، آخر الحركة |
| Cron/Triggers | موجود | كما هو (لا تغيير مطلوب) |

**قرار powerup:** النسخة المنشورة 0.4.0 ترفض حقول الكتالوج (0.18.0) وقراءتها مسطّحة فقط.
الأسوأ من غياب الأداة هو أداة قديمة تُعطي نتائج خاطئة؛ لذلك سُحبت، وبقي المحتوى — وهو
القيمة الحقيقية — كمهارات.

## 7) الواجهة بقت "شركة كمكان" (metaverse as code)

الصفحة الرئيسية `/` مبقتش لوحة تحكم — بقت **مبنى الشركة**:

- 10 غرف، كل غرفة = قسم من `company.toml` (مش hardcoded).
- كل وكيل = شخص بكسل بلون مشتق من الـslug، بيقف على مكتبه؛ لما يدخل جلسة بيقعد
  على المكتب ويشتغل بلمعة برتقالية.
- الغرفة/الوكيل قابلين للنقر: لوحة بتقول شغّال على إيه + روابط للملف والجلسات.
- HUD: عدد الوكلاء/الشغّالين/الأقسام + ساعة + بوابة للواجهة الكلاسيكية.
- dock سفلي: 8 أبواب للصفحات الوظيفية.

**القرار التقني:** 2D pixel art على canvas (480×270 مكبّرة بـ`image-rendering: pixelated`)
بدل 3D بـthree.js: صفر اعتماديات، تحميل فوري، يشتغل على الموبايل، والرسم كله
إجرائي (مفيش assets). الـ3D يبقى خطوة تانية لو احتجناه، مش شرط للفكرة.

الواجهة القديمة لم تُحذف بياناتها — بقت على `/overview` وكل الصفحات زي ما هي،
لأن حذف شاشات فيها شغل حقيقي (CRM، فواتير، جلسات) مش "استبدال واجهة"، ده فقد منتج.
