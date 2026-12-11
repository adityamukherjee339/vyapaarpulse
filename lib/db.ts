import "server-only";

/** Authenticated, merchant-scoped Supabase persistence. Every helper requires
 * the merchant UUID obtained from the verified Supabase session. */
export * from "@/lib/userDb";

export const hasSupabase = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);