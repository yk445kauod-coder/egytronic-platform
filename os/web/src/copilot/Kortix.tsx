import { useMemo, useState } from "react";
import { CopilotKitProvider, CopilotChat } from "@copilotkit/react-core/v2";
import { api } from "../api";
import { useI18n } from "../i18n";

/**
 * My Kortix, on CopilotKit.
 *
 * The chat surface is CopilotKit's; the buttons below it are our own API calls,
 * so the page is useful even before the agent is wired to frontend tools.
 * The public key comes from VITE_COPILOT_KEY at build time (never from git).
 */
export default function Kortix() {
  const { locale } = useI18n();
  const key = (import.meta.env.VITE_COPILOT_KEY as string | undefined) || "";
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const ar = locale === "ar";

  const Provider = CopilotKitProvider as unknown as (props: any) => any;
  const Chat = CopilotChat as unknown as (props: any) => any;

  const run = async (label: string, fn: () => Promise<string>) => {
    setBusy(label);
    setNote("");
    try {
      setNote(await fn());
    } catch (err) {
      setNote((err as Error).message);
    } finally {
      setBusy("");
    }
  };

  const actions = useMemo(
    () => [
      {
        label: ar ? "شغّل Webby على موقع" : "Run Webby on a site",
        go: () =>
          run("webby", async () => {
            const res = await api.webby({
              title: ar ? "صفحة هبوط جديدة" : "A new landing page",
              brief: ar ? "هوية Egytronic، عربي RTL، أقسام واضحة." : "Egytronic identity, RTL Arabic, clear sections.",
              capability: "website",
            } as any);
            return `${ar ? "جلسة" : "session"} ${res.session_id}`;
          }),
      },
      {
        label: ar ? "الجلسات الشغّالة" : "Running sessions",
        go: () =>
          run("sessions", async () => {
            const res = await api.sessions();
            const live = (res.sessions || []).filter((s: any) => ["running", "queued"].includes(String(s.status)));
            return live.length ? live.map((s: any) => `${s.id.slice(0, 12)} · ${s.status}`).join("\n") : ar ? "لا شيء يعمل الآن" : "nothing running";
          }),
      },
      {
        label: ar ? "الموافقات المعلّقة" : "Pending approvals",
        go: () =>
          run("approvals", async () => {
            const res = await api.approvals();
            const open = (res.approvals || []).filter((a: any) => String(a.status) === "pending");
            return open.length ? open.map((a: any) => `${a.id.slice(0, 12)} · ${a.title || a.kind || ""}`).join("\n") : ar ? "لا موافقات معلّقة" : "no pending approvals";
          }),
      },
    ],
    [ar],
  );

  return (
    <div className="kortix">
      <div className="kortix-bar">
        {actions.map((a) => (
          <button key={a.label} className="mv-btn ghost" onClick={a.go} disabled={Boolean(busy)}>
            {busy && busy === a.label ? "…" : a.label}
          </button>
        ))}
      </div>

      {note && <pre className="kortix-note mono">{note}</pre>}

      {key ? (
        <div className="kortix-chat">
          <Provider publicApiKey={key}>
            <Chat labels={{ title: "My Kortix", initial: ar ? "اسألني عن الشركة أو اطلب شغلاً." : "Ask about the company or request work." }} />
          </Provider>
        </div>
      ) : (
        <p className="kortix-note">
          {ar
            ? "مفتاح CopilotKit غير مضبوط في هذا البناء. الأزرار فوق شغّالة على الـAPI مباشرة."
            : "CopilotKit key is not set in this build. The buttons above call the API directly."}
        </p>
      )}
    </div>
  );
}
