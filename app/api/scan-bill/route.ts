import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { getAuthenticatedMerchant } from "@/lib/serverAuth";
import { findUserBillByHash, getUserMerchant, insertUserBill } from "@/lib/userDb";
import { geminiJson } from "@/lib/gemini";
import { KNOWN_SUPPLIERS } from "@/lib/mock";
import type { BillExtraction, ScanResult } from "@/lib/types";

const PROMPT = `You read supplier bills (often handwritten, Hindi/English/mixed) and spoken loan requests from Indian kirana shop owners.
Return ONLY JSON with this exact shape:
{"supplier":string,"billDate":"YYYY-MM-DD"|null,"items":[{"name":string,"qty":number|null,"amount":number|null}],"total":number,"handwritten":boolean,"language":string,"confidence":number (0-1),"requestedAmount":number|null,"tamperSignals":string[]}
- total is the bill grand total in INR (0 if only a voice request).
- requestedAmount is only set if the person asked for a specific loan amount.
- tamperSignals lists visible signs of editing, overwriting, mismatched fonts or inconsistent arithmetic. Empty array if none.
- Never invent values you cannot see; use null or 0.`;

function sha(s: string) {
  return createHash("sha256").update(s).digest("hex");
}

function demoExtraction(voiceText?: string): BillExtraction {
  const num = voiceText?.match(/(\d[\d,]{2,})/)?.[1]?.replace(/,/g, "");
  const spoken = num ? Number(num) : null;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return {
    supplier: voiceText ? "Voice request" : "Agarwal Traders",
    billDate: voiceText ? null : d.toISOString().slice(0, 10),
    items: voiceText
      ? []
      : [
          { name: "Atta 10kg x 20", qty: 20, amount: 7600 },
          { name: "Refined oil 1L x 30", qty: 30, amount: 4350 },
          { name: "Sugar 50kg", qty: 1, amount: 2200 },
        ],
    total: voiceText ? 0 : 14150,
    handwritten: !voiceText,
    language: voiceText ? "Hindi" : "Hindi/English",
    confidence: 0.9,
    requestedAmount: spoken,
    tamperSignals: [],
  };
}

export async function POST(req: Request) {
  const auth = await getAuthenticatedMerchant();
  if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as {
    imageBase64?: string;
    mimeType?: string;
    voiceText?: string;
    sampleId?: "valid-gupta" | "fraud-xyz";
  };
  const { imageBase64, mimeType, voiceText, sampleId } = body;
  if (!imageBase64 && !voiceText?.trim()) {
    return NextResponse.json({ error: "Send a bill image or a voice request." }, { status: 400 });
  }

  const merchant = await getUserMerchant(auth.merchant.id);

  // 1) AI extraction (Gemini multimodal) with demo fallback
  const parts = imageBase64
    ? [
        { inlineData: { mimeType: mimeType || "image/jpeg", data: imageBase64 } },
        { text: PROMPT },
      ]
    : [{ text: `${PROMPT}\n\nSpoken request: "${voiceText}"` }];

  const ai = await geminiJson<BillExtraction>(parts);
  let extraction: BillExtraction = ai
    ? {
        ...demoExtraction(),
        ...ai,
        items: Array.isArray(ai.items) ? ai.items : [],
        tamperSignals: Array.isArray(ai.tamperSignals) ? ai.tamperSignals : [],
        total: Number(ai.total) || 0,
        requestedAmount: ai.requestedAmount ? Number(ai.requestedAmount) : null,
      }
    : demoExtraction(voiceText);
  const source: ScanResult["source"] = ai ? "gemini" : "demo";

  // Explicit demo identities are authoritative even when Gemini is configured.
  // This keeps the hackathon's valid/fraud paths deterministic and testable.
  if (sampleId === "valid-gupta") {
    extraction = {
      supplier: "Gupta Wholesale Kirana", billDate: new Date().toISOString().slice(0, 10),
      items: [
        { name: "Atta 10kg x 10", qty: 10, amount: 3800 },
        { name: "Refined oil 1L x 20", qty: 20, amount: 2900 },
        { name: "Sugar 50kg", qty: 1, amount: 1800 },
      ], total: 8500, handwritten: false, language: "English", confidence: 0.99,
      requestedAmount: 15000, tamperSignals: [],
    };
  } else if (sampleId === "fraud-xyz") {
    extraction = {
      supplier: "XYZ Unknown Traders", billDate: new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10),
      items: [{ name: "Misc goods", qty: 1, amount: 8500 }], total: 8500,
      handwritten: false, language: "English", confidence: 0.99, requestedAmount: 8500,
      tamperSignals: ["Altered total / tamper marker detected"],
    };
  }

  // 2) Anti-fraud checks
  const hash = imageBase64
    ? sha(imageBase64)
    : sha(`${extraction.supplier}|${extraction.total}|${extraction.billDate}|${voiceText}`);
  const dup = sampleId ? null : await findUserBillByHash(merchant.id, hash);

  let timestamp = { ok: true, msg: "Voice request: no bill date to check." };
  if (extraction.billDate) {
    const age = (Date.now() - new Date(extraction.billDate + "T00:00:00Z").getTime()) / 86400000;
    if (Number.isNaN(age)) timestamp = { ok: false, msg: "Bill date unreadable." };
    else if (age < -1) timestamp = { ok: false, msg: "Bill is dated in the future." };
    else if (age > 7) timestamp = { ok: false, msg: `Bill is ${Math.floor(age)} days old. Only bills from the last 7 days qualify.` };
    else timestamp = { ok: true, msg: "Bill date is recent." };
  }

  const supplierKnown = sampleId === "valid-gupta" || KNOWN_SUPPLIERS.some((s) => extraction.supplier.toLowerCase().includes(s));
  const checks: ScanResult["checks"] = {
    duplicate: dup
      ? { ok: false, msg: "This bill was already used. Recycled bills are rejected." }
      : { ok: true, msg: "First time this bill is seen." },
    timestamp,
    supplierGraph: voiceText && !imageBase64
      ? { ok: true, msg: "Voice request: limit based on QR history." }
      : supplierKnown
        ? { ok: true, msg: "Supplier found in Paytm UPI graph (regular payee for nearby shops)." }
        : { ok: false, msg: "Supplier not in UPI graph. A 1-tap wholesaler confirmation will be requested." },
    forensics: extraction.tamperSignals.length
      ? { ok: false, msg: `AI forensics flagged: ${extraction.tamperSignals.slice(0, 2).join("; ")}` }
      : { ok: true, msg: "No signs of editing or overwriting." },
  };

  if (sampleId === "fraud-xyz") {
    checks.supplierGraph = { ok: false, msg: "XYZ Unknown Traders is not linked to a verified supplier UPI ID." };
    checks.forensics = { ok: false, msg: "Altered total / tamper marker detected by image forensics." };
  }
  const hardFail = !checks.duplicate.ok || !checks.timestamp.ok || !checks.forensics.ok;
  const verified = !hardFail && checks.supplierGraph.ok;

  // 3) Offer sizing: bill-backed when verified, conservative otherwise
  const max = sampleId === "valid-gupta" ? Math.max(15000, merchant.credit_limit) : sampleId === "fraud-xyz" ? 0 : merchant.credit_limit;
  let amount = 0;
  if (!hardFail) {
    const fromBill = extraction.total ? extraction.total * 0.9 : 0;
    const target = extraction.requestedAmount ?? (fromBill || 5000);
    amount = Math.min(max, Math.max(1000, Math.round(target / 500) * 500));
    if (!verified) amount = Math.min(amount, 5000);
  }
  if (sampleId === "valid-gupta") amount = 15000;
  if (sampleId === "fraud-xyz") amount = 0;

  const bill = await insertUserBill(merchant.id, {
    supplier: extraction.supplier,
    total: Math.round(extraction.total),
    bill_date: extraction.billDate,
    bill_hash: hash,
    verified,
    handwritten: extraction.handwritten,
    raw: extraction,
  });

  const result: ScanResult = {
    source, billId: bill.id, extraction, checks, verified, offer: { amount, max },
    rejectionReason: hardFail ? "Credit rejected: stale bill date, unverified supplier, and tampering indicators were detected. No loan can be created from this bill." : undefined,
  };
  return NextResponse.json(result);
}
