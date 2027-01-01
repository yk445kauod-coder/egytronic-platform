# التخزين: Drive (gasBase) كأنه bucket — hybrid

الصور ما تتحطش في R2 (R2 المجاني بيطلب كارت). التخزين كله بيعدّي من
`functions/_lib/storage.ts` بمزوّدين:

| الباب | إمتى | الحد | التكلفة |
|---|---|---|---|
| `s3` | دلوقتي — كائنات حقيقية على Drive بفهرس وETag | 20 ميجا | صفر (Drive) |
| `files` | لو `/s3` رد بخطأ (لمّة Drive أو bucket ناقص) | 8 ميجا | صفر (Drive) |
| `d1` | احتياطي أخير | 1.8 ميجا | صفر (D1) |

الترتيب في الكود: `s3` → `files` → `d1`، والرد بيقول مين خدم الطلب في حقل `door`.
باب `rows` (base64 جوّه جدول) اتشال بعد ما `s3` اشتغل: كان بيكتب ٢٠ ثانية
وكل مشاهدة بتقرأ base64 من الداتابيز.

قياسات فعلية على اللايف بعد نشر gasBase v246:

```
POST /api/storage/put → {"door":"s3","size":20}          8s دافي · 32s أول طلب
GET  /f/img/…/p10.png → 200 image/png · x-storage: gas   البايتات متطابقة
```

`/f/` بترجّع 503 مع `retry-after` لما gasBase يرد بمحدودية Google، مش 404 —
عشان المتصفح والكاش ما يخزّنوش «الملف مش موجود» غلط.

## اللي شغال فعلاً (متحقَّق منه على اللايف)

```
GET  /api/storage  → {"mode":"gas","gas":true}
POST /api/storage/put {name,contentType,dataBase64,kind,tenant}
     → 201 {"key":"img/tn_gas/myd48u7p.png","provider":"gas"}   ← 14 ثانية (كتابة Drive)
GET  /f/img/tn_gas/myd48u7p.png
     → 200 image/png · 16 bytes · x-storage: gas · cache 7 أيام  ← فوري
```

الجسم المتخزّن في Drive هو صف في جدول `files`:

```sql
create table files (key text, content_type text, size integer, data text, created_at text)
```

والوصول عن طريق MCP (JSON-RPC على `GAS_URL`) بأدوات `mb_upsert_rows` /
`mb_query_rows` / `mb_delete_where` / `mb_sql`. الكاش في `/f/` هو اللي بيخلي
القراءة فورية رغم إن القراءة من Drive بتاخد ٣–٤ ثواني.

## المفتاح: `key` مش `token` (تصحيح)

الدوكيومنتيشن بيقول `token: "A user token, the project service key, or the anon key"`.
عمليًا الـ **service key لازم يتبعت في `key`**:

```bash
# شغال
curl -sS -X POST https://gasbase.pages.dev/api -H 'content-type: text/plain' \
  -d '{"action":"rows","payload":{"project":"pfb3b5e2d5a","table":"files"},"key":"svc_…"}'

# مرفوض
… "token":"svc_…"   → {"ok":false,"error":"Forbidden: rows needs a key or a session"}
```

ولو الحقلين موجودين، `token` بياخد الأولوية ويرفض.

## عيوب gasBase اللي لقيتها

1. **API الـ objects (`/s3/...`) مش موجود.** `PUT /s3/<project>/<bucket>`،
   `PUT .../<key>`، `GET .../<key>`، `?prefix=` كلهم:
   `{"ok":false,"error":"s3BucketCheck_ is not defined"}` — ونفس الخطأ من
   `mb_create_bucket` و`mb_put_object`. دالة `s3BucketCheck_` ناقصة في Apps Script.

2. **إنشاء الجداول عبر MCP محتاج مفتاح dev** (`mb_create_table` → `requires dev (got service)`)
   مع إن `mb_sql` بينفّذ `CREATE TABLE` بنفس المفتاح. الدوكيومنتيشن بيقول
   service = «bypass policies»، فالسلوك مش متسق.

3. **`create table if not exists` مش مدعوم** بنفس الصيغة (خطأ: `Expected "(" near "not"`).

4. **فلتر `contains` بيرجّع صفر صفوف** على عمود نصي فيه تطابق فعلي؛ استخدمت `like 'prefix%'` بدلًا منه.

## البابين متجهزين: `/s3` أولاً، وبعده `rows`

الكود بيجرّب `/s3` الأول، ولو رجّع خطأ بينزل على `rows` من غير ما حد يحس.
الرد بيقول مين خدم الطلب:

```json
{"ok":true,"key":"img/tn_files/myd72jiu.png","provider":"gas","door":"files","size":20}
```

أول ما PR #48 يترفع على Apps Script، نفس الطلب هيبقى `"door":"s3"` (بايتات
مباشرة، ETag، بدون base64 في صفوف) — من غير أي تغيير عندنا.

## تفاصيل `/s3` لما يتفتح

التبديل بيبقى تغيير جسم دالتين في `storage.ts` (رفع/قراءة) على:

```
PUT  /s3/<project>/<bucket>/<key>   with header x-mb-key
GET  /s3/<project>/<bucket>/<key>
GET  /s3/<project>/<bucket>?prefix=
DELETE /s3/<project>/<bucket>?keys=
```

والكسب: بايتات مباشرة (من غير base64)، ETag و`If-None-Match`، وpresign للمتصفح.

## الإعداد الحالي

```bash
npx wrangler pages secret put GAS_URL   --project-name egytronic-os   # https://gasbase.pages.dev/mcp/<project>
npx wrangler pages secret put GAS_TOKEN --project-name egytronic-os   # service key
```
