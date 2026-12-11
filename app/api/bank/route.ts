import { NextResponse } from "next/server";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { getAuthenticatedMerchant, DEMO_MERCHANT_ID } from "@/lib/serverAuth";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import { demoBank } from "@/lib/demoStore";

const hashPin = (userId: string, pin: string) => {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(`${userId}:${pin}`, salt, 64).toString("hex")}`;
};

const verifyPin = (userId: string, pin: string, stored: string) => {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const actual = scryptSync(`${userId}:${pin}`, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

export async function GET() {
  const auth = await getAuthenticatedMerchant();
  if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (auth.merchant.id === DEMO_MERCHANT_ID) {
    return NextResponse.json({ linked: Boolean(demoBank.bankName && demoBank.last4), bank: { bank_name: demoBank.bankName, bank_last4: demoBank.last4, bank_ifsc: demoBank.ifsc }, demo: true });
  }
  try {
    const { data, error } = await getSupabaseAdmin().from("merchants").select("bank_name,bank_last4,bank_ifsc").eq("id", auth.merchant.id).single();
    if (error) throw error;
    return NextResponse.json({ linked: Boolean(data.bank_name && data.bank_last4), bank: data, demo: false });
  } catch (error) {
    console.error("[bank] Could not load linked bank metadata:", error);
    return NextResponse.json({ error: "Could not load bank details." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedMerchant();
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const body = await request.json() as { action?: string; bankName?: string; last4?: string; ifsc?: string; initialBalance?: number; demoPin?: string };
    const demoPin = body.demoPin ?? "";
    const isDemo = auth.merchant.id === DEMO_MERCHANT_ID;

    if (body.action === "add") {
      if (!body.bankName?.trim() || !/^\d{4}$/.test(body.last4 ?? "") || !/^\d{4}$/.test(demoPin)) {
        return NextResponse.json({ error: "Enter a bank name, four-digit account suffix and four-digit app demo verification code." }, { status: 400 });
      }
      if (body.ifsc && !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(body.ifsc.trim())) return NextResponse.json({ error: "Enter a valid IFSC code or leave it blank." }, { status: 400 });
      const initialBalance = Number(body.initialBalance);
      if (!Number.isFinite(initialBalance) || initialBalance < 0 || initialBalance > 100000000) return NextResponse.json({ error: "Enter a valid opening balance." }, { status: 400 });

      if (isDemo) {
        demoBank.bankName = body.bankName.trim();
        demoBank.last4 = body.last4!;
        demoBank.ifsc = body.ifsc?.trim().toUpperCase() ?? "";
        demoBank.balance = initialBalance;
        demoBank.pin = demoPin;
        return NextResponse.json({ ok: true, demo: true, bank: { name: demoBank.bankName, last4: demoBank.last4 } });
      }

      const { error } = await getSupabaseAdmin().from("merchants").update({
        bank_name: body.bankName.trim(), bank_last4: body.last4, bank_ifsc: body.ifsc?.trim().toUpperCase() || null,
        bank_balance: initialBalance, demo_pin_hash: hashPin(auth.userId, demoPin),
      }).eq("id", auth.merchant.id);
      if (error) throw error;
      return NextResponse.json({ ok: true, demo: false, bank: { name: body.bankName.trim(), last4: body.last4 } });
    }

    if (body.action === "check") {
      if (!/^\d{4}$/.test(demoPin)) return NextResponse.json({ error: "Enter your four-digit VyapaarPulse demo verification code." }, { status: 400 });
      if (isDemo) {
        if (demoPin !== demoBank.pin) return NextResponse.json({ error: "Incorrect demo verification code." }, { status: 403 });
        return NextResponse.json({ ok: true, demo: true, balance: demoBank.balance, bank: { name: demoBank.bankName, last4: demoBank.last4 }, checkedAt: new Date().toISOString() });
      }

      const { data, error } = await getSupabaseAdmin().from("merchants").select("bank_name,bank_last4,bank_balance,demo_pin_hash").eq("id", auth.merchant.id).single();
      if (error) throw error;
      if (!data.bank_name || !data.demo_pin_hash) return NextResponse.json({ error: "Link a bank account first." }, { status: 409 });
      if (!verifyPin(auth.userId, demoPin, data.demo_pin_hash)) return NextResponse.json({ error: "Incorrect demo verification code." }, { status: 403 });
      return NextResponse.json({ ok: true, demo: false, balance: Number(data.bank_balance), bank: { name: data.bank_name, last4: data.bank_last4 }, checkedAt: new Date().toISOString() });
    }
    return NextResponse.json({ error: "Unsupported bank action." }, { status: 400 });
  } catch (error) {
    console.error("[bank] Bank operation failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Bank operation failed." }, { status: 500 });
  }
}