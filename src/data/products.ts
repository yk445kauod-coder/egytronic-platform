export type Product = {
  slug: string;
  url: string;
  repo?: string;
  ar: { name: string; kind: string; what: string };
  en: { name: string; kind: string; what: string };
};

/* Our own products and open-source work, as opposed to client sites.
   Every URL here answers 200; nothing is listed before it ships. */
export const PRODUCTS: Product[] = [
  {
    slug: "cortex",
    url: "https://yk445kauod-coder.github.io/cortex/",
    repo: "https://github.com/yk445kauod-coder/cortex",
    ar: {
      name: "Cortex",
      kind: "لغة برمجة · مفتوحة المصدر",
      what: "لغة برمجة كاملة مكتوبة بـ Rust: آلة بايت كود، جامع نفايات، مصحّح أخطاء بالعربية والإنجليزية، وخادم لغوي ومحرر سطح مكتب وملعب في المتصفح يعمل بلا تثبيت.",
    },
    en: {
      name: "Cortex",
      kind: "Programming language · open source",
      what: "A full language written in Rust: bytecode VM, tracing GC, bilingual diagnostics, an LSP, a desktop IDE, and a browser playground that runs without installing anything.",
    },
  },
  {
    slug: "gasbase",
    url: "https://gasbase-edge.pages.dev",
    repo: "https://github.com/yk445kauod-coder/gasbase",
    ar: {
      name: "gasBase",
      kind: "منتج · باك إند على Google Drive",
      what: "باك إند كامل على Drive العميل نفسه: جداول، تسجيل دخول، صالحيات صفوف، ملفات، REST وMCP، مع لوحة تحكم على نمط Firebase.",
    },
    en: {
      name: "gasBase",
      kind: "Product · backend on Google Drive",
      what: "A backend that lives in the client's own Drive: tables, auth, row-level rules, files, REST and MCP, with a Firebase-style console.",
    },
  },
  {
    slug: "webside",
    url: "https://web-side.pages.dev",
    repo: "https://github.com/yk445kauod-coder/webside",
    ar: {
      name: "WebSide",
      kind: "منتج · باني مواقع",
      what: "باني مواقع بمحرر بلوكات، إصدارات موقع غير قابلة للتغيير، ولوحة مراجعة للمالك قبل النشر.",
    },
    en: {
      name: "WebSide",
      kind: "Product · website builder",
      what: "A website builder with a block editor, immutable site versions, and an owner review panel before anything goes live.",
    },
  },
  {
    slug: "wowdgits",
    url: "https://wowdgits.pages.dev",
    repo: "https://github.com/yk445kauod-coder/wowdgits",
    ar: {
      name: "wowdgits",
      kind: "مكتبة · ويدجت وأنظمة تصميم",
      what: "ويدجت جاهزة وأنظمة تصميم وصفحات هبوط: تنسخ الكود أو تضمّنه، بلا خطوة بناء.",
    },
    en: {
      name: "wowdgits",
      kind: "Library · widgets and design systems",
      what: "Ready-made widgets, design systems and landing pages: copy or embed the markup, no build step.",
    },
  },
];
