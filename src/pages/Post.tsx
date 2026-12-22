import type { ReactElement } from "react";
import Layout from "../layout/Layout";
import Seo from "../layout/Seo";
import FlowDiagram from "../motion/FlowDiagram";
import ReadingProgress from "../motion/ReadingProgress";
import Toc, { type TocItem } from "../motion/Toc";
import { bySlug, formatDate, postPath, type Post } from "../data/posts";
import type { Locale } from "../i18n/useLocale";

const BASE = "https://egytronic.pages.dev";

const ui = {
  ar: {
    back: "كل المقالات",
    minutes: "دقائق قراءة",
    ctaNote: "الأسعار معلنة بالجنيه المصري قبل البدء.",
    missing: "هذا المقال غير متوفر.",
    toc: "في هذا المقال",
  },
  en: {
    back: "All posts",
    minutes: "min read",
    ctaNote: "Prices are published in Egyptian pounds before work starts.",
    missing: "This post is not available.",
    toc: "In this article",
  },
} as const;

function renderBlocks(blocks: string[]) {
  const out: ReactElement[] = [];
  const headings: TocItem[] = [];
  let list: string[] = [];
  let headingIndex = 0;

  const flush = () => {
    if (!list.length) return;
    out.push(
      <ul key={`ul-${out.length}`} className="reveal">
        {list.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    );
    list = [];
  };

  blocks.forEach((block, i) => {
    if (block.startsWith("- ")) {
      list.push(block.slice(2));
      return;
    }
    flush();
    if (block.startsWith("## ")) {
      const label = block.slice(3);
      const id = `section-${headingIndex++}`;
      headings.push({ id, label });
      out.push(
        <h2 key={i} id={id} className="reveal">
          {label}
        </h2>
      );
      return;
    }
    out.push(
      <p key={i} className="reveal">
        {block}
      </p>
    );
  });
  flush();
  return { body: out, headings };
}

export default function PostPage({ locale, post }: { locale: Locale; post: Post }) {
  const path = postPath(locale, post.slug);
  const uiCopy = ui[locale];
  const { body, headings } = renderBlocks(post.body[locale]);

  const branded = `${post.title[locale]} | Egytronic`;
  const seoTitle = branded.length <= 62 ? branded : post.title[locale];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${BASE}${path}#article`,
    mainEntityOfPage: `${BASE}${path}`,
    headline: post.title[locale],
    description: post.excerpt[locale],
    datePublished: post.date,
    dateModified: post.date,
    inLanguage: locale === "ar" ? "ar" : "en",
    articleSection: post.tag[locale],
    wordCount: post.body[locale].join(" ").split(/\s+/).length,
    author: { "@id": `${BASE}/#founder` },
    publisher: { "@id": `${BASE}/#organization` },
    image: `${BASE}/assets/img/og-image.png`,
    isAccessibleForFree: true,
  };

  return (
    <Layout locale={locale} path={path}>
      <Seo
        locale={locale}
        path={path}
        title={seoTitle}
        description={post.excerpt[locale]}
        jsonLd={jsonLd}
      />
      <ReadingProgress />
      <main id="main">
        <article className="post">
          <header className="post__head">
            <div className="wrap post__head-inner">
              <a className="post__back" href={locale === "en" ? "/en/blog/" : "/blog/"}>
                ← {uiCopy.back}
              </a>
              <div className="post__meta">
                <span className="post__tag">{post.tag[locale]}</span>
                <span aria-hidden="true">·</span>
                <time dateTime={post.date}>{formatDate(post.date, locale)}</time>
                <span aria-hidden="true">·</span>
                <span>
                  {post.read} {uiCopy.minutes}
                </span>
              </div>
              <h1 className="post__title">{post.title[locale]}</h1>
              <p className="post__lede">{post.excerpt[locale]}</p>
              {post.slug === "cortex-language" ? <FlowDiagram locale={locale} /> : null}
            </div>
          </header>

          <div className="wrap post__body">
            <div className="post__grid">
              <Toc items={headings} title={uiCopy.toc} />
              <div className="post__prose">{body}</div>
            </div>

            <aside className="reveal mt-12 border border-line/70 bg-panel/50 p-5">
              <p className="text-[15px] leading-7 text-muted">{uiCopy.ctaNote}</p>
              <a
                className="mt-4 inline-flex items-center gap-2 font-mono text-[13px] uppercase tracking-[0.14em] text-gold"
                href={locale === "en" ? `/en${post.packageLink ?? "/pricing/"}` : (post.packageLink ?? "/pricing/")}
              >
                {(post.packageLink ?? "").startsWith("/contact")
                  ? locale === "en"
                    ? "Start your project"
                    : "ابدأ مشروعك"
                  : locale === "en"
                    ? "Order the related package"
                    : "اطلب الباقة المرتبطة"}{" "}
                ↗
              </a>
            </aside>
          </div>
        </article>
      </main>
    </Layout>
  );
}

export function postOrDefault(locale: Locale, slug: string) {
  const post = bySlug(slug);
  if (!post) throw new Error(`Unknown post: ${slug}`);
  return <PostPage locale={locale} post={post} />;
}
