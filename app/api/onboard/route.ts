import { NextResponse } from "next/server";
import { randomBytes, scryptSync } from "node:crypto";
import { getAuthenticatedUser } from "@/lib/serverAuth";
import { getSupabaseAdmin } from "@/lib/supabaseServer";

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return NextResponse.json({ error: "Please sign in before completing merchant setup." }, { status: 401 });
    const body = await request.json() as { shopName?: string; category?: string; city?: string; demoPin?: string };
    if (!body.shopName?.trim() || !body.category?.trim() || !body.city?.trim() || !/^\d{4}$/.test(body.demoPin ?? "")) {
      return NextResponse.json({ error: "Shop, category, city and a four-digit demo verification PIN are required." }, { status: 400 });
    }
    const salt = randomBytes(16).toString("hex");
    const demoPinHash = `${salt}:${scryptSync(`${user.id}:${body.demoPin}`, salt, 64).toString("hex")}`;
    const admin = getSupabaseAdmin();
    const values = { user_id: user.id, owner_name: user.user_metadata?.full_name ?? user.email ?? "Merchant", shop_name: body.shopName.trim(), category: body.category.trim(), city: body.city.trim(), upi_id: "", credit_limit: 15000, soundbox_active: true, repeat_customer_pct: 0, demo_pin_hash: demoPinHash };
    const { data: existing, error: lookupError } = await admin.from("merchants").select("id").eq("user_id", user.id).maybeSingle();
    if (lookupError) throw lookupError;
    const { error } = existing ? await admin.from("merchants").update(values).eq("user_id", user.id) : await admin.from("merchants").insert(values);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not complete merchant onboarding." }, { status: 500 });
  }
}