# مكتبة الأدوات والمعززات (Powerups)

كل سطر متحقَّق من GitHub API بتاريخ 2026-12-28: النجوم، الترخيص، آخر دفعة.

## أ) عندنا الآن

| الأصل | الترخيص | العدد | الحالة |
|---|---|---|---|
| `yk445kauod-coder/powerup` — كتالوج | MIT | **77 powerup** في 19 تصنيف | ✅ مستورد كمهارات `pw-*` (الـbinary القديم مسحوب) |
| `anthropics/skills` | مرفق | 19 مهارة | ✅ مستوردة |
| مهارات Egytronic المحلية | — | 25 | ✅ |
| سيرفرات MCP | متنوع | powerup, filesystem, fetch, memory, sequential-thinking | ✅ |

`powerup` أقوى أصل عندنا: ملفان (`POWERUP.md` + `powerup.yaml`) = أداة موثّقة، مع تحقق وتوقيع وتصدير إلى `SKILL.md`. أي powerup جديد = أداة جديدة لكل الوكلاء بدون كود.

## ب) مرشّحون للضم (مجاني، بلا Docker، بلا كارت)

| المستودع | ⭐ | الترخيص | يضيف إيه | خطوة الضم |
|---|---|---|---|---|
| `microsoft/markitdown` | 204.9k | MIT | تحويل PDF/Office/صور إلى markdown للموديل | MCP أو `run_shell pip install markitdown` |
| `unclecode/crawl4ai` | 89.5k | Apache-2.0 | زحف ويب نظيف قابل للاستخراج | MCP + cron |
| `browser-use/browser-use` | 124.5k | MIT | تصفّح حقيقي (نقر/ملء/لقطات) | MCP؛ يستهلك رام على الـrunner |
| `pyodide/pyodide` | 15.0k | MPL-2.0 | تنفيذ Python في WASM بلا صلاحيات | أداة `python_wasm` في `sandbox.py` |
| `BerriAI/litellm` | 66.3k | NOASSERTION | بوابة 100+ موديل، fallback وحدود | يستبدل سلسلة الموديلات عندنا |
| `langfuse/langfuse` | 39.1k | NOASSERTION | تتبّع تكلفة/جودة كل نداء موديل | self-host أو نسحبه لـD1 |
| `stanfordnlp/dspy` | 39.7k | MIT | برمجة البرومبت بدل تخمينه | تحسين برومبتات الوكلاء |
| `marimo-team/marimo` | 24.1k | Apache-2.0 | نوت-بوك تفاعلي كتقرير | تقارير للعميل |
| `SebastienWae/py-landlock` | 8 | MIT | عزل kernel لعملية Python | تحويط `run_shell` |
| `TetiAI/hivebox` | 61 | BSD-3-Clause | صندوق رمل خفيف للوكلاء | بديل عند الحاجة لعزل أقوى |
| `superradcompany/microsandbox` | 9.6k | Apache-2.0 | microVM محلي | يحتاج `/dev/kvm` — لا يعمل على runner مستضاف |
| `Pirol-ai/company-as-code` | 8 | Apache-2.0 | معيار "الشركة ككود" | مرجع لـ`company.yaml` |
| `W17ant/Claude-Office` | 485 | MIT | مكتب بكسل يوضّح شغل الوكلاء | بديل/إلهام لـSwarmBoard |
| `JuniorXcoder/hermes-virtual-office` | 197 | MIT | مكتب 3D بأقسام واجتماعات | إلهام واجهة |
| `e2b-dev/E2B` | 15.4k | Apache-2.0 | sandboxes سحابية | مرفوض: يحتاج كارت للتشغيل |

**ممنوع للبيع:** `eliautobot/my-virtual-office` (AGPL) — يُستخدم للإلهام فقط.

## ج) الترتيب المقترح (أثر ÷ جهد)

1. **Pyodide** كأداة `python_wasm` — أول تنفيذ كود غير موثوق عندنا بلا VM ولا Docker.
2. **markitdown** — كل عميل بيبعت PDF/عرض سعر؛ ده يخلي الوكيل يقراه.
3. **crawl4ai** — بحث ويب منظم بدل `http_get` الخام.
4. **litellm** — توحيد الموديلات وحدود التكلفة في مكان واحد.
5. **company.yaml** — ملف تعريف واحد للشركة يُطبَّق على D1 (يسدّ فجوة CompanyOS).

## د) لماذا سُحب binary الـpowerup

النسخة المنشورة `v0.4.0` لا تقرأ كتالوج `0.18.0`: ترفض حقل `category` وتتوقع
`powerups/<name>` مسطّحًا. العمل حولها (حذف الحقل + تسطيح الشجرة) كان ينجح لكنه
يعني أن كل تشغيل يعتمد على توافق مفقود. القرار: لا نشحن نسخة قديمة.
المحتوى (77 دليلًا) مستورد كما هو كمهارات، ويُعاد تفعيل الـMCP في يوم واحد
عند نشر إصدار مطابق للكتالوج (`REGISTRY["powerup"]` سطر واحد في `agents/mcp.py`).
