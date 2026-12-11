import "server-only";
import { cookies } from "next/headers";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import type { Merchant } from "@/lib/types";

export const DEMO_MERCHANT_ID = "00000000-0000-0000-0000-000000000001";
export const DEMO_MERCHANT: Merchant = {
  id: DEMO_MERCHANT_ID,
  user_id: null,
  owner_name: "Ramesh Sharma",
  shop_name: "Sharma Brass & Kirana",
  category: "Kirana",
  city: "Moradabad",
  upi_id: "sharmabrass@paytm",
  credit_limit: 15000,
  score_bonus: 0,
  soundbox_active: true,
  repeat_customer_pct: 64,
  bank_name: "State Bank of India",
  bank_last4: "4821",
  bank_ifsc: "",
  bank_balance: 24500,
  demo_pin_hash: "demo-only",
};

export async function getAuthenticatedUser() {
  const token = (await cookies()).get("vp_access_token")?.value;
  if (!token) return null;
  try {
    const { data: { user }, error } = await getSupabaseAdmin().auth.getUser(token);
    return error || !user ? null : user;
  } catch (error) {
    console.error("[auth] Supabase token verification failed:", error);
    return null;
  }
}

export async function getAuthenticatedMerchant(): Promise<{ userId: string; merchant: Merchant } | null> {
  const jar = await cookies();
  const user = await getAuthenticatedUser();
  if (user) {
    try {
      const { data, error } = await getSupabaseAdmin().from("merchants").select("*").eq("user_id", user.id).maybeSingle();
      if (!error && data) return { userId: user.id, merchant: data as Merchant };
      if (error) console.error("[auth] Merchant lookup failed:", error);
    } catch (error) {
      console.error("[auth] Merchant lookup unavailable:", error);
    }
  }
  if (jar.get("vp_demo_mode")?.value === "1") {
    return { userId: "demo-user", merchant: { ...DEMO_MERCHANT } };
  }
  return null;
}

export async function requireAuthenticatedMerchant() {
  const result = await getAuthenticatedMerchant();
  if (!result) throw new Error("UNAUTHENTICATED");
  return result;
}