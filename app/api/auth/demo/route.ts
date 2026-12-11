import { NextResponse } from "next/server";
import { randomBytes, scryptSync } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import { mockSales } from "@/lib/mock";

const DEMO_EMAIL = "demo@vyapaarpulse.in";
const DEMO_PASSWORD = "DemoUser@2026!";
const DEMO_PIN = "1234";

function hashDemoPin(userId: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(`${userId}:${DEMO_PIN}`, salt, 64).toString("hex")}`;
}

function demoFallback(reason: unknown) {
  console.error("[demo-login] Supabase demo provisioning/sign-in failed; using isolated demo session:", reason);
  const response = NextResponse.json({ ok: true, mode: "demo-fallback", message: "Demo session started. Changes in fallback mode are temporary." });
  response.cookies.set("vp_access_token", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  response.cookies.set("vp_demo_mode", "1", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 8 });
  return response;
}

export async function POST() {
  try {
    const admin = getSupabaseAdmin();
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!url || !anonKey) throw new Error("Supabase URL or publishable/anon key is missing; service-role keys cannot be used as a password-login public key.");

    // 1. Ensure demo auth user exists and is email-confirmed
    let userId: string | null = null;
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: "Ramesh Sharma" },
    });

    if (created?.user) {
      userId = created.user.id;
    } else if (createError) {
      const { data: listData, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      if (listError) throw listError;
      const existingUser = listData.users.find((u) => u.email?.toLowerCase() === DEMO_EMAIL);
      if (!existingUser) throw createError;
      userId = existingUser.id;
      const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password: DEMO_PASSWORD, email_confirm: true });
      if (updateError) throw updateError;
    }

    if (!userId) throw new Error("Could not provision demo user.");

    // 2. Ensure merchant row exists with linked bank & PIN 1234
    const { data: existingMerchant, error: merchantLookupError } = await admin
      .from("merchants")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (merchantLookupError) throw merchantLookupError;

    let merchantId = existingMerchant?.id as string | undefined;

    if (!merchantId) {
      const { data: inserted, error: insertError } = await admin
        .from("merchants")
        .insert({
          user_id: userId,
          owner_name: "Ramesh Sharma",
          shop_name: "Sharma Brass & Kirana",
          category: "Kirana",
          city: "Moradabad",
          upi_id: "sharmabrass@paytm",
          credit_limit: 15000,
          soundbox_active: true,
          repeat_customer_pct: 64,
          bank_name: "State Bank of India",
          bank_last4: "4821",
          bank_balance: 24500,
          demo_pin_hash: hashDemoPin(userId),
        })
        .select("id")
        .single();
      if (insertError) throw insertError;
      merchantId = inserted.id;
    } else {
      const { error: updateError } = await admin.from("merchants").update({
        owner_name: "Ramesh Sharma", shop_name: "Sharma Brass & Kirana", category: "Kirana", city: "Moradabad",
        upi_id: "sharmabrass@paytm", bank_name: "State Bank of India", bank_last4: "4821", bank_balance: 24500,
        demo_pin_hash: hashDemoPin(userId),
      }).eq("id", merchantId);
      if (updateError) throw updateError;
    }

    // 3. Seed 30 days of QR sales if the demo merchant has fewer than 10 days recorded
    if (merchantId) {
      const { count, error: countError } = await admin
        .from("daily_sales")
        .select("day", { count: "exact", head: true })
        .eq("merchant_id", merchantId);
      if (countError) throw countError;

      if ((count ?? 0) < 10) {
        const rows = mockSales(30).map((s) => ({
          merchant_id: merchantId,
          day: s.day,
          amount: s.amount,
          txns: s.txns,
        }));
        const { error: seedError } = await admin.from("daily_sales").upsert(rows, { onConflict: "merchant_id,day" });
        if (seedError) throw seedError;
      }
    }

    // 4. Sign in to obtain a valid session token and set cookie
    const authClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    });
    if (signInError || !signInData.session) throw signInError ?? new Error("Could not sign in demo merchant.");

    const response = NextResponse.json({
      ok: true,
      demoCredentials: { email: DEMO_EMAIL, pin: DEMO_PIN },
    });
    response.cookies.set("vp_access_token", signInData.session.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60,
    });
    response.cookies.set("vp_demo_mode", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    return demoFallback(error);
  }
}
