import { OPTIONS } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { byId } from "@/lib/fields";
import { dash, log } from "@/lib/staff";
import { storage } from "@/lib/storage";

/** Whose contract or ID card this is. Nothing for photos: they load by themselves on every page and would fill the log. */
const PAPER = `
  SELECT CASE WHEN d.kind::text LIKE 'id_card%' THEN 'Opened an ID card' ELSE 'Opened a contract' END AS action, r.full_name || ', ' || r.unit_number AS about
    FROM access_request_documents d JOIN access_requests r ON r.id = d.request_id WHERE d.file_id = $1
  UNION ALL
  SELECT CASE WHEN o.buyer_id_file_id = $1 THEN 'Opened an ID card' ELSE 'Opened a contract' END, o.buyer_name || ', ' || u.number
    FROM ownership_transfers o JOIN units u ON u.id = o.unit_id WHERE $1 IN (o.contract_file_id, o.buyer_id_file_id)
  UNION ALL
  SELECT 'Opened an ID card', coalesce((SELECT string_agg(DISTINCT m.full_name || ', ' || u.number, '; ') FROM unit_members m JOIN units u ON u.id = m.unit_id WHERE m.user_id = c.user_id AND m.status = 'active'), 'Change ' || c.id)
    FROM login_changes c WHERE c.id_file_id = $1
  LIMIT 1`;

/**
 * Contracts, ID cards and residents' photos open only for employees who can open the page they belong to.
 * Opening a contract or an ID card is written in the activity log first. Without that line the file isn't sent.
 */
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
  const [paper] = await db<{ action: string; about: string }>(PAPER, [params.id]);
  if (paper) await log(db, staff, "approvals", paper.action, paper.about);
  return new Response(stored.body, { headers: { "Content-Type": file.content_type, "Content-Disposition": file.content_type.startsWith("image/") ? "inline" : `attachment; filename="document-${params.id}.pdf"` } });
});
export { OPTIONS };
