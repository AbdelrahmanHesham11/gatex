import { ApiError } from "./errors";

/** The most lines in one file, so a download can't use up the memory. */
export const MOST_LINES = 20_000;

/**
 * Residents choose their guests' names. Excel runs a cell that starts with one of these signs as a formula,
 * so a quote goes in front of it.
 */
const cell = (value: unknown) => {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};

/** Opens in Excel. The mark at the start tells Excel that the text can be Arabic. */
export function csv(name: string, head: string[], lines: unknown[][]): Response {
  if (lines.length > MOST_LINES) throw new ApiError(422, "too_many_lines");
  const text = "\uFEFF" + [head, ...lines].map((line) => line.map(cell).join(",")).join("\r\n") + "\r\n";
  return new Response(text, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
}
