import { z } from "zod";
import { OPTIONS } from "@/lib/api";
import { note } from "@/lib/dash-fields";
import { ApiError } from "@/lib/errors";
import { byId, object } from "@/lib/fields";
import { dash, log } from "@/lib/staff";

const body = object({ document: z.enum(["ownership_contract", "rental_contract", "id_card_front", "id_card_back"]), note });

/** The resident sees which document in the app and sends it there. */
export const POST = dash("access_requests", 2, { ...byId, body }, async ({ db, staff, params, body }) => {
  const [asked] = await db<{ full_name: string; unit_number: string }>("UPDATE access_requests SET status = 'document_needed', needed_document = $2, note = $3 WHERE id = $1 AND status = 'waiting' RETURNING full_name, unit_number", [params.id, body.document, body.note]);
  if (!asked) throw new ApiError(409, "already_decided");
  await db("INSERT INTO access_request_events (request_id, event, staff_id, note) VALUES ($1, 'document_asked', $2, $3)", [params.id, staff.id, body.note]);
  await log(db, staff, "approvals", "Asked for a document", `${asked.full_name}, ${asked.unit_number}`);
});
export { OPTIONS };
