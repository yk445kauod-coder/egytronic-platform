# العربية وRTL

## الترتيب والاتجاه
- `<html lang="ar" dir="rtl">` دائماً. لا تعتمد على `direction` في CSS فقط.
- استخدم `margin-inline-start/end` و`padding-inline-*` بدل `left/right`.
- `text-align: start` لا `left`. الأيقونات الاتجاهية (سهم، رجوع) تُعكس بـ`transform: scaleX(-1)`.
- الأرقام: عربية-هندية (٠١٢) للعرض التسويقي، لاتينية (012) للأسعار والكميات داخل الجداول.

## الخطوط
- Alexandria للعناوين، Cairo/Almarai للنص، Amiri للاقتباس. حمّلها من Google Fonts مع `display=swap`.
- `line-height: 1.7–1.9` للعربية (أطول من اللاتينية). لا `letter-spacing` موجب أبداً — يقطّع الحروف.
- `font-feature-settings` غير مطلوب؛ لا تستخدم `text-transform: uppercase`.

## أخطاء شائعة ترفضها المراجعة
- `letter-spacing` على نص عربي.
- خلط اتجاه في نفس السطر (سعر لاتيني داخل جملة عربية) بدون `<bdi>` أو `unicode-bidi: isolate`.
- صور تحتوي نصاً إنجليزياً مرسوماً — استخدم نصاً حقيقياً.
- `text-overflow: ellipsis` على عنوان عربي طويل بدل التفاف سليم.
