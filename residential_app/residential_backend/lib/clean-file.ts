import { ApiError } from "./errors";

const damaged = () => new ApiError(422, "file_damaged");

/** The type comes from the bytes, never from what the caller says. Photos lose their location, camera and comments. */
export function cleanFile(bytes: Buffer): { type: string; bytes: Buffer } {
  try {
    if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { type: "image/jpeg", bytes: cleanJpeg(bytes) };
    if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return { type: "image/png", bytes: cleanPng(bytes) };
    if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return { type: "image/webp", bytes: cleanWebp(bytes) };
  } catch (error) {
    if (error instanceof RangeError) throw damaged(); // a length inside the file points outside it
    throw error;
  }
  if (bytes.toString("latin1", 0, 5) === "%PDF-") return { type: "application/pdf", bytes };
  throw new ApiError(415, "file_type_not_allowed");
}

function cleanJpeg(b: Buffer): Buffer {
  const kept: Buffer[] = [b.subarray(0, 2)];
  let turn = 1;
  let at = 2;
  for (;;) {
    if (b.readUInt8(at) !== 0xff) throw damaged();
    const marker = b.readUInt8(at + 1);
    if (marker === 0xff) { at++; continue; }
    if (marker === 0xd9) break; // the end. Phones hide a whole video after it: that goes too
    const next = at + 2 + b.readUInt16BE(at + 2);
    if (next > b.length || next < at + 4) throw damaged();
    const part = b.subarray(at, next);
    const isExtra = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    const isNeeded = marker === 0xe0 || marker === 0xee || (marker === 0xe2 && part.toString("latin1", 4, 15) === "ICC_PROFILE");
    if (marker === 0xe1) turn = readTurn(part) ?? turn;
    if (!isExtra || isNeeded) kept.push(part);
    at = next;
    if (marker === 0xda) { // picture data runs until the next real marker
      let end = at;
      for (;;) {
        end = b.indexOf(0xff, end);
        if (end < 0 || end + 1 >= b.length) throw damaged();
        const m = b[end + 1];
        if (m === 0 || (m >= 0xd0 && m <= 0xd7)) end += 2;
        else if (m === 0xff) end++;
        else break;
      }
      kept.push(b.subarray(at, end));
      at = end;
    }
  }
  if (turn > 1) kept.splice(1, 0, Buffer.from(`ffe100224578696600004d4d002a00000008000101120003000000010${turn.toString(16).padStart(3, "0")}000000000000`, "hex"));
  return Buffer.concat([...kept, Buffer.from([0xff, 0xd9])]);
}

/** Which way up the photo is: the one detail worth keeping. */
function readTurn(part: Buffer): number | undefined {
  try {
    if (part.toString("latin1", 4, 8) !== "Exif") return undefined;
    const t = part.subarray(10);
    const little = t.toString("latin1", 0, 2) === "II";
    const u16 = (o: number) => (little ? t.readUInt16LE(o) : t.readUInt16BE(o));
    const dir = little ? t.readUInt32LE(4) : t.readUInt32BE(4);
    for (let i = 0, n = u16(dir); i < n; i++) {
      const entry = dir + 2 + i * 12;
      if (u16(entry) === 0x0112) { const v = u16(entry + 8); return v >= 1 && v <= 8 ? v : undefined; }
    }
  } catch { /* broken details are dropped anyway */ }
  return undefined;
}

function cleanPng(b: Buffer): Buffer {
  const kept = [b.subarray(0, 8)];
  const drop = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);
  for (let at = 8; ; ) {
    const next = at + 12 + b.readUInt32BE(at);
    if (next > b.length) throw damaged();
    const kind = b.toString("latin1", at + 4, at + 8);
    if (!drop.has(kind)) kept.push(b.subarray(at, next));
    if (kind === "IEND") return Buffer.concat(kept);
    at = next;
  }
}

function cleanWebp(b: Buffer): Buffer {
  const kept: Buffer[] = [];
  const end = 8 + b.readUInt32LE(4);
  if (end > b.length) throw damaged();
  for (let at = 12; at < end; ) {
    const size = b.readUInt32LE(at + 4);
    const next = at + 8 + size + (size % 2);
    if (next > end) throw damaged();
    const kind = b.toString("latin1", at, at + 4);
    const part = Buffer.from(b.subarray(at, next));
    if (kind === "VP8X") part[8] &= ~0x0c; // no longer says "has details"
    if (kind !== "EXIF" && kind !== "XMP ") kept.push(part);
    at = next;
  }
  if (!kept.length) throw damaged();
  const body = Buffer.concat(kept);
  const head = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}
