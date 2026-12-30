import { OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { dash } from "@/lib/staff";
import { storage } from "@/lib/storage";

/** Contracts, ID cards and residents' photos open only for employees who can open the page they belong to. */
//comment: Opening an ID card or contract isn't logged, we can't tell who looked at it ~AbdoHe
export const GET = dash(null, 0, byId, async ({ db, staff, params }) => {
  const [file] = await db<{ storage_key: string; content_type: string }>(
    `SELECT f.storage_key, f.content_type FROM files f WHERE f.id = $1 AND (
       f.uploaded_by_staff_id = $2
       OR EXISTS (SELECT 1 FROM facilities WHERE photo_file_id = f.id) OR EXISTS (SELECT 1 FROM posts WHERE photo_file_id = f.id AND status = 'published')
       OR EXISTS (SELECT 1 FROM staff_permissions p WHERE p.staff_id = $2 AND CASE p.page
            WHEN 'access_requests' THEN EXISTS (SELECT 1 FROM access_request_documents WHERE file_id = f.id) OR EXISTS (SELECT 1 FROM ownership_transfers WHERE f.id IN (contract_file_id, buyer_id_file_id))
            WHEN 'profile_changes' THEN EXISTS (SELECT 1 FROM profile_changes WHERE new_file_id = f.id) OR EXISTS (SELECT 1 FROM login_changes WHERE id_file_id = f.id) OR EXISTS (SELECT 1 FROM unit_members WHERE photo_file_id = f.id)
            WHEN 'household' THEN EXISTS (SELECT 1 FROM household_requests WHERE new_file_id = f.id) OR EXISTS (SELECT 1 FROM unit_members WHERE photo_file_id = f.id)
            WHEN 'maintenance' THEN EXISTS (SELECT 1 FROM maintenance_photos WHERE file_id = f.id)
            WHEN 'news' THEN EXISTS (SELECT 1 FROM posts WHERE photo_file_id = f.id)
            ELSE false END))`, [params.id, staff.id]);
  if (!file) throw notFound();
  const stored = await storage().get(file.storage_key);
  if (!stored) throw notFound();
  return new Response(stored.body, { headers: { "Content-Type": file.content_type, "Content-Disposition": file.content_type.startsWith("image/") ? "inline" : `attachment; filename="document-${params.id}.pdf"` } });
});
export { OPTIONS };
