// The documents of the sample data: a one-page contract, and a plain picture for photos and ID cards.
// Reads "name type" lines, writes the files into the folder.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const folder = process.argv[2];
mkdirSync(folder, { recursive: true });

function contract(name) {
  const text = `BT /F1 22 Tf 72 740 Td (Sample contract) Tj /F1 12 Tf 0 -36 Td (Made-up document, only to show the dashboard.) Tj 0 -20 Td (${name}) Tj ET`;
  const parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>', `<</Length ${text.length}>>stream\n${text}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let pdf = '%PDF-1.4\n';
  const at = parts.map((p, i) => { const start = pdf.length; pdf += `${i + 1} 0 obj${p}endobj\n`; return start; });
  const table = pdf.length;
  return pdf + `xref\n0 6\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${table}\n%%EOF\n`;
}

/** A head and shoulders in two colors. */
function picture(name) {
  const w = 480, h = 480, tint = [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 50, rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const person = Math.hypot(x - 240, y - 190) < 85 || Math.hypot((x - 240) / 1.1, y - 470) < 160;
    rows.set(person ? [176, 104, 42 + tint] : [226, 214, 200 - tint], y * (w * 3 + 1) + 1 + x * 3);
  }
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

for (const line of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
  const [name, type] = line.split(' ');
  writeFileSync(`${folder}/${name}`, type === 'application/pdf' ? contract(name) : picture(name));
}
