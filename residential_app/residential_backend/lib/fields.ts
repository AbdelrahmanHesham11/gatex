import { z } from "zod";

/** Unknown fields are refused, so nobody can slip in "status": "approved". */
export const object = z.strictObject;

const clean = /^[^\p{Cc}\u202A-\u202E\u2066-\u2069]*$/u; // no control characters, no marks that flip text direction
export const id = z.union([z.number().int().positive().max(1e15), z.string().regex(/^[1-9]\d{0,14}$/).transform(Number)]);
export const line = (min: number, max: number) => z.string().trim().min(min).max(max).regex(clean);
export const paragraph = (min: number, max: number) =>
  z.string().trim().min(min).max(max).refine((v) => clean.test(v.replace(/[\n\t]/g, "")));
export const mobile = z.string().regex(/^\+[1-9]\d{7,14}$/);
export const email = z.email().max(200);
/** Money as text, so no cent is lost on the way. */
export const money = z.string().regex(/^\d{1,9}(\.\d{1,2})?$/).refine((v) => Number(v) > 0);
export const day = z.iso.date();
export const hour = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const code = z.string().regex(/^\d{6}$/);
/** Not trimmed: a space can be part of it. */
export const password = z.string().min(8).max(128);
export const client = z.enum(["app", "web"]);
export const language = z.enum(["en", "ar"]);

export const byId = { params: object({ id }) };
export const unitQuery = object({ unit_id: id });
/** Newest first. Send the last id you have as `before` to get the next page. */
export const unitPage = object({ unit_id: id, before: id.optional() });
export const PAGE = 30;
export const START = Number.MAX_SAFE_INTEGER;
