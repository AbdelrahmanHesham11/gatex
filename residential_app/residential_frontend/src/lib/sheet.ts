import { ApiError } from './api';

/** The rows of a .csv file or of the first sheet of an .xlsx file, as text. Read in the browser: the file itself is never sent anywhere. */
export async function readSheet(file: File): Promise<string[][]> {
  if (file.size > 5_000_000) throw new ApiError(422, 'file_too_long');
  const bytes = new Uint8Array(await file.arrayBuffer());
  try { return bytes[0] === 0x50 && bytes[1] === 0x4b ? await readExcel(bytes) : readCsv(decode(bytes)); } catch { throw new ApiError(422, 'file_not_table'); }
}

function decode(bytes: Uint8Array): string {
  if (bytes.includes(0)) throw new Error('not text');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1256').decode(bytes); } // how older Excel saves Arabic
}

export function readCsv(text: string): string[][] {
  const first = text.slice(0, text.indexOf('\n') + 1 || undefined);
  const by = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += c; i++; }
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === by) { rows.at(-1)!.push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows;
}

const MOST = 40_000_000; // unpacked, so a small file can't fill the memory

/** An .xlsx file is a zip of XML files. */
async function readExcel(bytes: Uint8Array<ArrayBuffer>): Promise<string[][]> {
  const view = new DataView(bytes.buffer), names = new TextDecoder();
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('no zip');
  const files = new Map<string, { at: number; size: number; packed: boolean }>();
  let p = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const nameLength = view.getUint16(p + 28, true), local = view.getUint32(p + 42, true);
    files.set(names.decode(bytes.subarray(p + 46, p + 46 + nameLength)), { at: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), size: view.getUint32(p + 20, true), packed: view.getUint16(p + 10, true) === 8 });
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  let left = MOST;
  const xml = async (name: string) => {
    const f = files.get(name);
    if (!f) return null;
    let stream: ReadableStream<Uint8Array> = new Blob([bytes.subarray(f.at, f.at + f.size)]).stream();
    if (f.packed) stream = stream.pipeThrough(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>);
    const reader = stream.getReader(), decoder = new TextDecoder();
    let text = '';
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      left -= part.value.length;
      if (left < 0) throw new Error('too big');
      text += decoder.decode(part.value, { stream: true });
    }
    return new DOMParser().parseFromString(text + decoder.decode(), 'application/xml');
  };
  const all = (from: Document | Element, tag: string) => [...from.getElementsByTagNameNS('*', tag)];
  const book = await xml('xl/workbook.xml'), links = await xml('xl/_rels/workbook.xml.rels');
  const sheet = book && all(book, 'sheet')[0], link = sheet && [...sheet.attributes].find((a) => a.localName === 'id' && a.name !== 'id')?.value;
  const target = links && all(links, 'Relationship').find((r) => r.getAttribute('Id') === link)?.getAttribute('Target');
  const page = await xml(target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml');
  if (!page) throw new Error('no sheet');
  const text = (e: Element) => all(e, 't').filter((x) => x.parentElement?.localName !== 'rPh').map((x) => x.textContent).join('');
  const strings = await xml('xl/sharedStrings.xml'), shared = strings ? all(strings, 'si').map(text) : [];
  return all(page, 'row').slice(0, 5000).map((row) => {
    const cells: string[] = [];
    all(row, 'c').forEach((c, i) => {
      const letters = c.getAttribute('r')?.match(/^[A-Z]+/)?.[0], at = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : i;
      if (at > 200) return;
      const value = all(c, 'v')[0]?.textContent ?? '', type = c.getAttribute('t');
      cells[at] = type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ? text(c) : /e/i.test(value) && Number.isSafeInteger(Number(value)) ? String(Number(value)) : value;
    });
    return Array.from(cells, (c) => c ?? '');
  });
}

export interface ImportRow { line: number; number: string; area: string; type: string; owner_name: string; owner_mobile: string }
const TITLES: Record<Exclude<keyof ImportRow, 'line'>, RegExp> = {
  number: /^(apartment|unit|flat|number|الشقة|رقم الشقة|الوحدة|رقم الوحدة)( number)?$/, area: /^(area|building|المنطقة|المبنى)$/, type: /^(type|unit type|apartment type|النوع|نوع الشقة|نوع الوحدة)$/,
  owner_name: /^(owner|owner name|name|المالك|اسم المالك)$/, owner_mobile: /^(mobile|mobile number|owner mobile|phone|phone number|رقم الموبايل|الموبايل|رقم الهاتف|الهاتف)$/,
};

/** Finds the columns by their titles, in any order, and leaves out empty rows. `line` is the row number that Excel shows. */
export function toApartments(rows: string[][]): ImportRow[] {
  const heads = (rows[0] ?? []).map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());
  const at = Object.fromEntries(Object.entries(TITLES).map(([k, title]) => [k, heads.findIndex((h) => title.test(h))])) as Record<keyof typeof TITLES, number>;
  if (at.number < 0 || at.area < 0 || at.type < 0) throw new ApiError(422, 'file_no_titles');
  const get = (row: string[], k: keyof typeof TITLES) => (at[k] < 0 ? '' : (row[at[k]] ?? '').replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu, ' ').trim());
  const found = rows.slice(1).map((row, i) => ({ line: i + 2, number: get(row, 'number'), area: get(row, 'area'), type: get(row, 'type'), owner_name: get(row, 'owner_name'), owner_mobile: toMobile(get(row, 'owner_mobile')) }))
    .filter((r) => r.number || r.area || r.type || r.owner_name || r.owner_mobile);
  if (!found.length) throw new ApiError(422, 'file_empty');
  if (found.length > 2000) throw new ApiError(422, 'file_too_long');
  return found;
}

/** Excel drops the + and the first zero. 1001234567, 01001234567 and 00201001234567 are all +201001234567. */
export function toMobile(value: string): string {
  const digits = value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\s().-]/g, '');
  if (/^0?1[0125]\d{8}$/.test(digits)) return `+20${digits.replace(/^0/, '')}`;
  if (/^00[1-9]\d{7,14}$/.test(digits)) return `+${digits.slice(2)}`;
  if (/^201[0125]\d{8}$/.test(digits)) return `+${digits}`;
  return digits;
}
