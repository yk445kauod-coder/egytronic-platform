# التخزين: Drive (gasBase) كأنه bucket — hybrid

الصور ما تتحطش في R2 (R2 المجاني بيطلب كارت). التخزين كله بيعدّي من
`functions/_lib/storage.ts` بمزوّدين:

| المزوّد | إمتى | الحد | التكلفة |
|---|---|---|---|
| `gas` | لما `GAS_URL` مضبوط | 8 ميجا | صفر (Drive) |
| `d1` | احتياطي | 1.8 ميجا | صفر (D1) |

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

## عيوب gasBase اللي لقيتها (لازم تتصلّح عندهم)

1. **API الـ objects (`/s3/...`) مش موجود أصلاً.**
   `PUT /s3/<project>/<bucket>` و`PUT .../<key>` و`GET .../<key>` و`?prefix=`
   كلهم بيرجعوا:
   `{"ok":false,"error":"s3BucketCheck_ is not defined"}`
   ونفس الخطأ من أدوات MCP: `mb_create_bucket` و`mb_put_object`.
   الدوكيومنتيشن بيوصف الـ endpoints دي بالتفصيل — الكود وراها ناقص دالة `s3BucketCheck_`.

2. **`/api` ما بيعرفش الـ service key.**
   `POST /api {"action":"tables","payload":{"project":"…"},"token":"svc_…"}`
   → `Forbidden: tables needs a key or a session`.
   جرّبت: `token` في الجسم، `x-mb-key`، `x-mb-token`، `Authorization: Bearer`،
   `?key=`، `payload.key`، `text/plain` و`application/json`، ومع/بدون `project`.
   نفس المفتاح شغال على `/mcp/<project>` — يعني المشكلة في تحقّق المفتاح داخل `/api`.

3. **إنشاء الجداول محتاج مفتاح dev** (`mb_create_table` → `requires dev (got service)`)
   مع إن `mb_sql` بينفّذ `CREATE TABLE` بنفس المفتاح. الدوكيومنتيشن بيقول
   service = «bypass policies»، فالسلوك مش متسق.

4. **`create table if not exists` مش مدعوم** بنفس الصيغة (خطأ: `Expected "(" near "not"`).

5. **فلتر `contains` بيرجّع صفر صفوف** على عمود نصي فيه تطابق فعلي؛ استخدمت `like 'prefix%'` بدلًا منه.

## لما `/s3` يتصلّح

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
