# Shopify (Dawn)

- ابدأ من `Shopify/dawn` (MIT). لا تعدّل في `assets/base.css` مباشرة — أضف `assets/egytronic.css`.
- الأقسام في `sections/`: كل قسم له `{% schema %}` مع `settings` قابلة للتحرير من الأدمن.
- الألوان من `settings_schema.json`: `--color-accent: #FF6A00`.
- RTL: Shopify يدعم `dir` ديناميكياً؛ استخدم `margin-inline` لا `margin-left`.
- الخطوط: حمّل إلى `assets/` واستخدم `@font-face` — تسريع أفضل من Google Fonts.
- اختبر Theme Check: `shopify theme check`.
