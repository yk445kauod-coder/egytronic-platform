# PWA

## الحد الأدنى
- `manifest.webmanifest`: name, short_name, start_url, display=standalone, theme_color=#FF6A00, background_color=#0b0b0b, icons 192/512 (maskable).
- Service worker: cache-first للأصول الثابتة، network-first للـHTML، ونسخة احتياطية أوفلاين.
- `<meta name="theme-color">` + `apple-touch-icon`.
- تسجيل الـSW بعد `load`، وبلا `console.log`.

## التثبيت
- التقط `beforeinstallprompt` واعرض زر "أضف للشاشة" داخل الواجهة (لا بانر تلقائي).
- اختبر offline: اقطع الشبكة في DevTools وأعد التحميل — يجب أن تظهر الصفحة.

## ميزانية الأداء
- LCP < 2.5s على 4G، CLS < 0.1، JS < 200KB مضغوط.
- لا مكتبات ثقيلة لموقع تسويقي. صور SVG أو `<img loading="lazy">` بأبعاد محددة.
