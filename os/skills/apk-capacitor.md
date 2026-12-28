# APK من PWA

## محلياً
```
npm i -D @capacitor/cli && npm i @capacitor/core @capacitor/android
npx cap init "Egytronic App" com.egytronic.app --web-dir=dist
npm run build && npx cap add android && npx cap sync
cd android && ./gradlew assembleDebug
```
الملف: `android/app/build/outputs/apk/debug/app-debug.apk`.

## عبر GitHub Actions (بدون Docker)
- `actions/setup-java@v4` (temurin 17) + `android-actions/setup-android@v3` + `gradle/actions/setup-gradle@v4`.
- شغّل `npx cap sync` ثم `./gradlew assembleRelease` (وقّع بمفتاح من Secrets).
- ارفع الـAPK: `softprops/action-gh-release` عند وجود tag.

## قواعد
- لا تضع مفاتيح توقيع في git. استخدم `secrets.KEYSTORE_BASE64`.
- اختبر على جهاز حقيقي؛ المحاكي يكذب في الأداء.
