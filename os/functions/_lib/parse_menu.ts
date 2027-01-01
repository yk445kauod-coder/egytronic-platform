// Deterministic menu parsing. No model, no network: text in, items out.
// Money is the anchor. A line with a price and a name is an item; everything
// else is a section header or noise.

const NUM = /(?:^|[\s:•\-–—|])(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+)\s*(?:ج|جنيه|جنية|جم|egp|le|sar|ر\.س|درهم|ريال|\$|usd)?\s*$/i;

export type MenuItem = { name: string; price: number; section: string; raw: string };

const strip = (s: string) =>
  s.replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim();

function toNumber(token: string): number {
  const t = token.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const cleaned = t.replace(/[^\d.,]/g, '');
  // "1,200" and "1.200" are thousands; "12.5" and "12,50" are decimals.
  const thousands = /^\d{1,3}([.,]\d{3})+$/.test(cleaned);
  const normal = thousands ? cleaned.replace(/[.,]/g, '') : cleaned.replace(',', '.');
  const n = Number.parseFloat(normal);
  return Number.isFinite(n) ? n : NaN;
}

export function parseMenuText(input: string): { items: MenuItem[]; sections: string[] } {
  const lines = String(input || '')
    .split(/\r?\n/)
    .map(strip)
    .filter((l) => l.length > 1 && !/^[|+\-=_\s]+$/.test(l));

  const items: MenuItem[] = [];
  const sections: string[] = [];
  let section = '';

  for (const line of lines) {
    // A markdown table row: | name | price |  (a leading header row is skipped)
    if (line.startsWith('|')) {
      const cells = line.split('|').map(strip).filter(Boolean);
      if (cells.length < 2) continue;
      const last = cells[cells.length - 1];
      const price = toNumber(last);
      const name = cells[0];
      if (!Number.isFinite(price) || /^(name|الصنف|المنتج|item|price|السعر)$/i.test(name)) continue;
      items.push({ name, price, section, raw: line });
      continue;
    }

    const m = line.match(NUM);
    const price = m ? toNumber(m[1]) : NaN;
    const name = m ? source(line, m) : '';
    if (m && Number.isFinite(price) && price > 0 && name.length >= 2) {
      items.push({ name, price, section, raw: line });
      continue;
    }

    // No price: a short line with no digits is a section header.
    if (line.length <= 40 && !/\d/.test(line) && line.split(' ').length <= 6) {
      section = line.replace(/[:•\-–—]+$/, '').trim();
      if (section) sections.push(section);
    }
  }

  const seen = new Set<string>();
  const unique = items.filter((i) => {
    const k = `${i.name.toLowerCase()}|${i.price}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { items: unique, sections: [...new Set(sections)] };
}

function source(line: string, match: RegExpMatchArray): string {
  const name = line.slice(0, match.index ?? 0).replace(/[\s:•\-–—|.]+$/, '').trim();
  return name.replace(/\s*[.·]{2,}\s*$/, '').trim();
}
