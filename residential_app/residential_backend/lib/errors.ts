export class ApiError extends Error {
  constructor(public status: number, public code: string, public fields?: string[]) {
    super(code);
  }
}

export const notFound = () => new ApiError(404, "not_found");

const statusOf: Record<string, number> = {
  daily_limit: 429, number_daily_limit: 429, network_daily_limit: 429, channel_daily_limit: 429, wait_before_resend: 429,
  role_is_stronger_than_yours: 403, stronger_than_you: 403, not_yourself: 403,
  not_allowed: 403, no_access_to_unit: 403, passes_not_allowed: 403, not_your_home: 403, not_your_file: 403,
  only_an_owner_can_transfer: 403, only_an_owner_can_answer: 403,
};

/** Turns a database error into a safe answer. Undefined = unexpected, so the caller only hears "server_error". */
export function fromDatabase(error: unknown): ApiError | undefined {
  const { code, message = "", constraint } = error as { code?: string; message?: string; constraint?: string };
  if (code === "P0001" && /^[a-z_]{3,40}$/.test(message)) return new ApiError(statusOf[message] ?? 409, message);
  if (code === "P0002") return notFound();
  if (constraint === "bookings_once_uq") return new ApiError(409, "home_has_booking"); // a driver doesn't see the family's bookings
  if (code === "23505") return new ApiError(409, "already_exists");
  if (code === "23514" || code === "23502" || code === "23503" || code?.startsWith("22")) return new ApiError(422, "not_valid");
  if (code === "42501") return new ApiError(403, "not_allowed");
  if (code === "57014" || code === "40P01" || code === "40001" || code === "53300") return new ApiError(503, "try_again");
  return undefined;
}
