import { OPTIONS, publicEndpoint } from "@/lib/api";
import { notFound } from "@/lib/errors";

const nothingHere = publicEndpoint({}, async () => { throw notFound(); });

export { nothingHere as GET, nothingHere as POST, nothingHere as PUT, nothingHere as PATCH, nothingHere as DELETE, OPTIONS };
