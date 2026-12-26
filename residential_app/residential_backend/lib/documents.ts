import { z } from "zod";
import { id, object } from "./fields";

export const document = object({ file_id: id, kind: z.enum(["ownership_contract", "rental_contract", "id_card_front", "id_card_back"]) });
