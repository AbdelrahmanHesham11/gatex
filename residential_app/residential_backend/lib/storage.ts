import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { binding, setting, type Bucket } from "./config";

/** Private storage: R2 on Cloudflare, a folder on a developer's computer. Keys are made by us, never by a caller. */
export function storage(): Bucket {
  const bucket = binding("FILES");
  if (bucket) return bucket;
  const folder = setting("STORAGE_DIR");
  return {
    async put(key, value) { await mkdir(folder, { recursive: true }); await writeFile(join(folder, key), value); },
    async get(key) {
      const bytes = await readFile(join(folder, key)).catch(() => null);
      return bytes && { body: new Blob([new Uint8Array(bytes)]).stream() };
    },
    async delete(key) { await rm(join(folder, key), { force: true }); },
  };
}
