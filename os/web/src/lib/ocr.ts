// OCR runs in the customer's browser. The image never leaves the machine and no
// API is billed: tesseract.js is fetched once from a CDN, then cached.
type Ocr = { recognize: (img: string, lang: string, opts?: any) => Promise<{ data: { text: string } }> };

let loading: Promise<Ocr> | null = null;

function load(): Promise<Ocr> {
  if ((window as any).Tesseract) return Promise.resolve((window as any).Tesseract);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
      s.onload = () => resolve((window as any).Tesseract);
      s.onerror = () => reject(new Error("تعذّر تحميل محرك OCR"));
      document.head.appendChild(s);
    });
  }
  return loading;
}

export async function readImage(imageUrl: string, onProgress?: (p: number, stage: string) => void): Promise<string> {
  const t = await load();
  const { data } = await t.recognize(imageUrl, "ara+eng", {
    logger: (m: any) => {
      if (onProgress && typeof m.progress === "number") onProgress(m.progress, String(m.status || ""));
    },
  });
  return data.text || "";
}
