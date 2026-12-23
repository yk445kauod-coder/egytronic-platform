import Layout from "../layout/Layout";
import Seo from "../layout/Seo";
import { faqNode, offerCatalogNode } from "../layout/Schema";
import type { Locale } from "../i18n/useLocale";
import GoogleCard from "../sections/GoogleCard";
import { Block0, Products, Systems, Transform, Capabilities, How, About, Faq, Contact, Journal } from "../sections/index/index";

const og = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Egytronic",
  url: "https://egytronic.pages.dev/",
  logo: "https://egytronic.pages.dev/assets/img/icon-512.png",
  description:
    "تحوّل رقمي لنشاطك: مواقع وهويات وأنظمة إدارية وذكاء اصطناعي، تُبنى على مراحل واضحة وتنزل تشتغل عندك.",
  founder: { "@type": "Person", name: "Yousef Khamis" },
  sameAs: ["https://github.com/yk445kauod-coder/egytronic-platform"],
};

export default function Home({ locale }: { locale: Locale }) {
  const path = locale === "en" ? "/en/" : "/";
  return (
          <Layout locale={locale} path={path} subnav={[
        { href: "#products", label: "الباقات" },
        { href: "#capabilities", label: "الخدمات" },
        { href: "#how", label: "المنهجية" },
        { href: "#about", label: "عن الشركة" },
        { href: "#faq", label: "الأسئلة" },
      ]} cta={{ href: "/pricing/", label: "احجز باقتك" }}>
      <Seo
        locale={locale}
        path={path}
        title="Egytronic | برمجة وتطوير مواقع في مصر — يوسف خميس"
        description="برمجة وتطوير مواقع وأنظمة في مصر: موقع تعريفي، متجر، نظام إداري، أو تطبيق ويب. مراحل واضحة وأسعار معلنة، والكود ملكك. يشرف عليه يوسف خميس وفريق Egytronic."
        jsonLd={[faqNode(locale), offerCatalogNode(locale)]}
      />
      <main id="main">
        <Block0 />
        <Products />
        <Systems />
        <Transform />
        <Capabilities />
        <How />
        <About />
        <Journal />
        <Faq />
        <GoogleCard />
        <Contact />
      </main>
    </Layout>
  );
}
