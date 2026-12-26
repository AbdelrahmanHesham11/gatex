import { z } from "zod";
import { day, id, language, object, paragraph } from "./fields";

/** `done` = already decided. */
export const queue = object({ tab: z.enum(["waiting", "done"]).default("waiting"), before: id.optional() });
export const reason = z.string().regex(/^[a-z]+\.[a-z_]+$/).max(60);
export const note = paragraph(1, 500).optional();
export const decision = z.discriminatedUnion("approve", [object({ approve: z.literal(true), note }), object({ approve: z.literal(false), reason, note })]);
/** Waiting ones oldest first, all of them. Decided ones newest first, 30 at a time. */
export const page = (table: string, waiting: string) => ({
  waiting: `${table}.status IN (${waiting}) ORDER BY ${table}.id LIMIT 200`,
  done: `${table}.status NOT IN (${waiting}) AND ${table}.id < $1 ORDER BY ${table}.id DESC LIMIT 30`,
});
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
export const search = z.string().trim().max(60).default("");
