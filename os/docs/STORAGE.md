# التخزين: Drive كأنه bucket (hybrid)

الصور والملفات ما تتحطش في R2 — R2 المجاني لسه بيطلب كارت. التخزين بيعدّي من
طبقة واحدة اسمها `functions/_lib/storage.ts` ولها مزوّدان:

| المزوّد | إمتى | الحد | التكلفة |
|---|---|---|---|
| `gas` | لما `GAS_URL` مضبوط | 8 ميجا للملف | صفر (Drive) |
| `d1` | احتياطي لما Drive مش مربوط | 1.8 ميجا للملف | صفر (D1 free) |

المتصل (المتجر، صاحب المتجر، الاستوديو) بينده `put / get / del / list` وبس. لو Drive
وقع، الرفع بيرجع لـ D1 بدل ما يضيع — من غير ما الكود اللي فوق يعرف.

## العقد اللي gasBase لازم تنفّذه

`GAS_URL` = رابط الـ Pages function في مشروع gasbase (مثال `https://gasbase.pages.dev/api/drive`).
كل الطلبات بتروح بـ `Authorization: Bearer <GAS_TOKEN>`.

### 1) رفع — `POST ?action=put`

```json
{
  "key": "img/tn_x/abc123.png",
  "contentType": "image/png",
  "dataBase64": "iVBORw0KGgo...",
  "folder": "egytronic"
}
```

الرد المتوقع:

```json
{ "ok": true, "key": "img/tn_x/abc123.png", "fileId": "1AbC...", "size": 12345 }
```

### 2) قراءة — `GET ?action=get&key=...`

أي واحد من الاتنيين:

- تدفّق البايتات مباشرة مع `content-type` الصحيح (الأسرع، وده المفضّل)، أو
- `{ "ok": true, "contentType": "image/png", "dataBase64": "..." }`

### 3) حذف — `POST ?action=del&key=...` → `{ "ok": true }`

### 4) قائمة — `GET ?action=list&prefix=img/tn_x/`

```json
{ "ok": true, "files": [ { "key": "img/tn_x/abc123.png", "size": 12345, "at": "2026-12-27T10:00:00Z" } ] }
```

## في طرفنا

```bash
POST /api/storage/put      # JSON: {name, contentType, dataBase64, kind, tenant} أو multipart
GET  /api/storage          # {mode:"gas"|"d1"}
GET  /api/storage/list?prefix=img/
POST /api/storage/del      # {key}
GET  /f/<key>              # البايتات، كاش ٧ أيام، رأس x-storage يقول مين رد
```

## التفعيل

```bash
npx wrangler pages secret put GAS_URL   --project-name egytronic-os
npx wrangler pages secret put GAS_TOKEN --project-name egytronic-os
```

بمجرد ما `GAS_URL` يتكتب، `GET /api/storage` بيرجع `mode:"gas"` وكل الرفع الجديد
بيروح Drive. الملفات القديمة اللي في D1 بتفضل تتقرأ عادي — القراءة بتجرّب Drive
الأول وبعدين D1.
