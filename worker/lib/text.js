// Pure string helpers. No env, no I/O, so they can be unit tested in plain Node.

export const mdText = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

// Same entity pass as mdText, but keeps the line breaks a block element left behind.
const inline = (t) =>
  t
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

const BLOCK = /<(h[1-6]|p|ul|ol|li|div|section|article|table|tr|blockquote)\b/i;

export const htmlToMarkdown = (html) => {
  const start = html.indexOf("<body");
  let out = start === -1 ? html : html.slice(start);
  out = out
    .replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(nav|footer|header|aside)[\s\S]*?<\/\1>/gi, "")
    .replace(/<a[^>]*class="skip"[^>]*>[\s\S]*?<\/a>/gi, "")
    .replace(/<(\w+)[^>]*\baria-hidden="true"[^>]*>[\s\S]*?<\/\1>/gi, "");
  // A <strong> around a whole block is a layout wrapper, not emphasis. Unwrap it
  // before the block rules run, or its whitespace flattening eats the headings.
  out = out.replace(/<(strong|b|em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (m, tag, inside) => (BLOCK.test(inside) ? inside : m));
  // cards that put a heading inside an <li> read as one item, not "- ## title"
  out = out.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `- ${mdText(t)}\n`);
  out = out.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n${"#".repeat(+n)} ${mdText(t)}\n`);
  out = out.replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, t) => {
    const label = mdText(t) || href;
    return `[${label}](${href})`;
  });
  out = out
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, t) => (inline(t) ? `**${inline(t)}**` : ""))
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, t) => (inline(t) ? `*${inline(t)}*` : ""));
  out = out.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_, t) => `\n${t}\n`);
  out = out.replace(/<br\s*\/?>/gi, "\n");
  out = out.replace(/<[^>]+>/g, " ");
  return out
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
    .concat("\n");
};

export const clean = (value, max) =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";

export const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

export const int = (value, fallback = null) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
};

export const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
