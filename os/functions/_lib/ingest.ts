import { geminiInline } from './llm';
import type { Env } from './http';

export type Ingested = { kind: string; source: string; text: string; bytes: number };

const UA = 'Mozilla/5.0 (compatible; EgytronicOS/1.0; +https://egytronic.com)';

// Drive share links open an HTML viewer; the file itself is one id away.
function normalise(raw: string): string {
  let url = raw.trim();
  const drive = url.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/);
  if (drive) return `https://drive.google.com/uc?export=download&id=${drive[1]}`;
  const docs = url.match(/docs\.google\.com\/(document|spreadsheets)\/d\/([A-Za-z0-9_-]+)/);
  if (docs) {
    return docs[1] === 'document'
      ? `https://docs.google.com/document/d/${docs[2]}/export?format=txt`
      : `https://docs.google.com/spreadsheets/d/${docs[2]}/export?format=csv`;
  }
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url;
}

function htmlToText(html: string): { title: string; text: string } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, ' ')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n');
  return { title, text: body.trim() };
}

const EXTRACT = `اقرا الصورة أو الملف ده بعناية. فيه منيو أو قائمة أسعار. اكتب كل صنف شايفه بسرعه.` + `استخرج قائمة الخدمات أو الأصناف وأسعارها كما هي مكتوبة.
أعد JSON فقط: {"title":"اسم النشاط إن وجد","items":[{"name":"الصنف","price":"السعر","note":"تفصيل قصير"}],"phone":"رقم إن وجد"}
لا تخترع أي صنف أو سعر غير موجود في الملف. لو السعر مش مكتوب اكتب "حسب الطلب".`;

export async function ingest(env: Env, raw: string): Promise<Ingested> {
  const source = normalise(raw);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let res: Response;
  try {
    res = await fetch(source, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: controller.signal });
  } catch (e) {
    throw new Error(`مش قادر أوصل للّينك (${e instanceof Error ? e.message : 'network'}).`);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`اللينك رجّع ${res.status}. اتأكد إنه عام ومش محتاج تسجيل دخول.`);

  const type = (res.headers.get('content-type') || '').toLowerCase();
  const buf = new Uint8Array(await res.arrayBuffer());
  const bytes = buf.byteLength;
  if (bytes > 18 * 1024 * 1024) throw new Error('الملف أكبر من ١٨ ميجا. ارفع نسخة أصغر.');

  if (type.includes('text/html') || type.includes('application/xhtml')) {
    const { title, text } = htmlToText(new TextDecoder().decode(buf));
    if (text.length < 40) throw new Error('الصفحة مفيهاش نص كفاية (ممكن تكون محتاجة JavaScript أو تسجيل دخول).');
    return { kind: 'html', source, bytes, text: `${title}\n\n${text}`.slice(0, 24000) };
  }

  if (type.includes('text/csv') || type.includes('text/plain') || type.includes('application/json')) {
    return { kind: 'text', source, bytes, text: new TextDecoder().decode(buf).slice(0, 24000) };
  }

  if (type.includes('application/pdf') || type.startsWith('image/')) {
    const mime = type.includes('pdf') ? 'application/pdf' : type.split(';')[0];
    let base64 = '';
    for (let i = 0; i < buf.length; i += 8192) {
      base64 += String.fromCharCode(...buf.subarray(i, i + 8192));
    }
    const { text, model } = await geminiInline(env, mime, btoa(base64), EXTRACT);
    return { kind: mime === 'application/pdf' ? 'pdf' : 'image', source, bytes, text: `${text}\n<!-- ${model} -->` };
  }

  if (type.includes('spreadsheetml') || type.includes('ms-excel')) {
    throw new Error('ملفات Excel (xlsx) محتاجة تحويل. صدّرها CSV أو صورها وهنقراها.');
  }

  throw new Error(`نوع الملف مش مدعوم (${type || 'unknown'}). المدعوم: صفحة ويب، PDF، صورة، CSV، TXT، Google Docs/Sheets، Drive.`);
}
