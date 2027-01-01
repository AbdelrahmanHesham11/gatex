import { z } from "zod";
import { day, id, language, object, paragraph, START } from "./fields";

export const search = z.string().trim().max(60).default("");
/** One tab of a list of requests, or only the one with this `id`. */
export const queue = object({ tab: z.enum(["waiting", "document_needed", "approved", "rejected"]).default("waiting"), q: search, before: id.optional(), id: id.optional() });
export const reason = z.string().regex(/^[a-z]+\.[a-z_]+$/).max(60);
export const note = paragraph(1, 500).optional();
export const decision = z.discriminatedUnion("approve", [object({ approve: z.literal(true), note }), object({ approve: z.literal(false), reason, note })]);
/** What follows WHERE. Waiting ones oldest first, all of them. Decided ones newest first, 30 at a time. `texts` = the columns a search looks in. */
export function listOf(table: string, texts: string[], query: z.output<typeof queue>): [where: string, values: unknown[]] {
  if (query.id) return [`${table}.id = $1`, [query.id]];
  const found = `($1 = '' OR ${texts.map((t) => `position(lower($1) IN lower(coalesce(${t}, ''))) > 0`).join(" OR ")})`;
  if (query.tab === "waiting" || query.tab === "document_needed") return [`${table}.status = '${query.tab}' AND ${found} ORDER BY ${table}.id LIMIT 200`, [query.q]];
  return [`${table}.status IN (${query.tab === "approved" ? "'approved'" : "'rejected', 'cancelled'"}) AND ${found} AND ${table}.id < $2 ORDER BY ${table}.id DESC LIMIT 30`, [query.q, query.before ?? START]];
}
export const skills = z.array(z.enum(["air_conditioning", "plumbing", "electrical", "doors_locks", "carpentry", "painting", "other"])).max(7);

/**
 * A place in a long list that is sorted by time: microseconds and the id, because many rows can share a millisecond.
 * `at(column)` makes it, `beyond(column, n)` compares with the two values from `split`.
 */
export const cursor = z.string().regex(/^\d{1,17}_\d{1,15}$/).optional();
export const at = (column: string) => `(extract(epoch FROM ${column}) * 1000000)::bigint::text`;
export const split = (value?: string): [string | null, string | null] => (value ? (value.split("_") as [string, string]) : [null, null]);
export const beyond = (time: string, id: string, n: number) => `($${n}::bigint IS NULL OR (${time}, ${id}) < ('epoch'::timestamptz + $${n}::bigint * interval '1 microsecond', $${n + 1}::bigint))`;

const MONTH = 31, days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 864e5 + 1;
/** Days of a download, both included. */
export const range = (most = MONTH) => object({ from: day, to: day, lang: language.default("en") }).refine((v) => days(v.from, v.to) >= 1 && days(v.from, v.to) <= most, { path: ["to"] });
