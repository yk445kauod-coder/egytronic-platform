import { useState } from "react";
import Layout from "../layout/Layout";
import Seo from "../layout/Seo";
import { pageNode } from "../layout/Schema";
import type { Locale } from "../i18n/useLocale";

type State = "idle" | "sending" | "done" | "error";

const INTERESTS = [
  { value: "all", ar: "كل ما ننشره", en: "Everything" },
  { value: "articles", ar: "مقالات ونصائح", en: "Articles and tips" },
  { value: "systems", ar: "أنظمة وأتمتة", en: "Systems and automation" },
  { value: "offers", ar: "عروض وباقات", en: "Offers and packages" },
];

export default function FollowPage({ locale }: { locale: Locale }) {
  const en = locale === "en";
  const path = en ? "/en/follow/" : "/follow/";
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setState("sending");
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; code?: string };
      if (response.ok && body.ok) {
        setState("done");
        setMessage(
          en
            ? "Saved. One message when something in your list ships, nothing else."
            : "تم التسجيل. رسالة واحدة عند صدور ما اخترته، ولا شيء غيرها.",
        );
        form.reset();
        return;
      }
      setState("error");
      setMessage(
        body.code === "rate"
          ? en
            ? "Too many attempts from this device. Try again later."
            : "محاولات كثيرة من هذا الجهاز. حاول بعد قليل."
          : en
            ? "Check the fields: a name, and a valid email if you add one."
            : "راجع الحقول: الاسم، وبريد إلكتروني صحيح إن أدخلته.",
      );
    } catch {
      setState("error");
      setMessage(en ? "No connection. Try again in a moment." : "لا يوجد اتصال. حاول بعد لحظة.");
    }
  }

  return (
    <Layout locale={locale} path={path}>
      <Seo
        locale={locale}
        path={path}
        title={en ? "Keep in touch | Egytronic" : "أخبرنا بما يهمّك | Egytronic"}
        description={
          en
            ? "No account and no password. Your name, what interests you, and an email if you want one message when it ships."
            : "لا حاجة إلى حساب أو كلمة مرور: اسمك، وما يهمّك، وبريدك إن رغبت — ورسالة واحدة عند صدور ما اخترته."
        }
        jsonLd={pageNode(locale, path, en ? "Keep in touch" : "أخبرنا بما يهمّك", "Subscribe to Egytronic updates")}
      />
      <main id="main">
        <section className="section page-top follow" aria-labelledby="follow-title">
          <div className="wrap follow__wrap">
            <div className="section-head reveal">
              <span className="px-tag">{en ? "Keep in touch" : "ابقَ على تواصل"}</span>
              <h1 id="follow-title">{en ? "Tell us what you care about" : "أخبرنا بما يهمّك"}</h1>
              <p>
                {en
                  ? "No account and no password. Your name, what interests you, and an email if you want a message when something you picked ships."
                  : "لا حاجة إلى حساب أو كلمة مرور: اسمك، وما يهمّك، وبريدك إن رغبت — ورسالة واحدة عند صدور ما اخترته."}
              </p>
            </div>

            <form className="follow__form reveal" onSubmit={submit} noValidate>
              <div className="field">
                <label htmlFor="fl-name">{en ? "Your name" : "اسمك"}</label>
                <input
                  id="fl-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={80}
                  placeholder={en ? "Your name" : "اسمك"}
                />
              </div>

              <div className="field">
                <label htmlFor="fl-email">
                  {en ? "Email" : "بريدك"} <span className="field__opt">({en ? "optional" : "اختياري"})</span>
                </label>
                <input
                  id="fl-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={120}
                  dir="ltr"
                  placeholder="name@example.com"
                />
              </div>

              <div className="field">
                <label htmlFor="fl-interest">{en ? "What interests you?" : "ما يهمّك؟"}</label>
                <select id="fl-interest" name="interest" defaultValue="all">
                  {INTERESTS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {en ? item.en : item.ar}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field field--trap" aria-hidden="true">
                <label htmlFor="fl-website">website</label>
                <input id="fl-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
              </div>

              <div className="follow__actions">
                <button className="px-btn" type="submit" disabled={state === "sending"}>
                  {state === "sending" ? (en ? "Saving…" : "جارٍ التسجيل…") : en ? "Sign me up" : "سجّلني"}
                </button>
                <p className="follow__note">
                  {en
                    ? "We use the name and interest to decide what to write next, and the email for that one message. No second list, no data selling."
                    : "نستخدم الاسم والاهتمام لتحديد ما نكتبه لاحقًا، والبريد للرسالة الواحدة. لا قائمة ثانية، ولا بيع بيانات."}
                </p>
              </div>

              <p className={`follow__status${state === "error" ? " is-error" : ""}`} role="status" aria-live="polite">
                {message}
              </p>
            </form>
          </div>
        </section>
      </main>
    </Layout>
  );
}
