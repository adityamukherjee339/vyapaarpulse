"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Loader2,
  Mic,
  ShieldCheck,
  Sparkles,
  Upload,
  XCircle,
} from "lucide-react";
import { buildKfs } from "@/lib/kfs";
import { inr } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { Check, Lang, MerchantPayload, ScanResult } from "@/lib/types";

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve({ base64: result.split(",")[1] ?? "", mimeType: file.type || "image/jpeg" });
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function drawSampleBill(opts: { supplier: string; total: number; lines: string[]; date?: Date }): { base64: string; mimeType: string } {
  const canvas = document.createElement("canvas");
  canvas.width = 420;
  canvas.height = 320;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fffdf6";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#d8d2bd";
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.fillStyle = "#1f2937";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText(opts.supplier, 28, 48);
  ctx.font = "14px sans-serif";
  ctx.fillText(`Bill Date: ${(opts.date ?? new Date()).toISOString().slice(0, 10)}`, 28, 74);
  let y = 110;
  for (const line of opts.lines) {
    ctx.fillText(line, 28, y);
    y += 26;
  }
  ctx.font = "bold 18px sans-serif";
  ctx.fillText(`Total: Rs ${opts.total.toLocaleString("en-IN")}`, 28, y + 14);
  const dataUrl = canvas.toDataURL("image/png");
  return { base64: dataUrl.split(",")[1] ?? "", mimeType: "image/png" };
}

function CheckRow({ label, check }: { label: string; check: Check }) {
  return (
    <div className="flex items-start gap-2 py-1.5">
      {check.ok ? (
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-paytm-green" />
      ) : (
        <XCircle size={16} className="mt-0.5 shrink-0 text-paytm-red" />
      )}
      <div>
        <p className="text-xs font-semibold text-paytm-navy">{label}</p>
        <p className="text-[11px] text-paytm-muted">{check.msg}</p>
      </div>
    </div>
  );
}

export default function LoanFlow({
  data,
  lang,
  onLoanChanged,
}: {
  data: MerchantPayload;
  lang: Lang;
  onLoanChanged: () => void;
}) {
  const [tab, setTab] = useState<"bill" | "voice">("bill");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [amount, setAmount] = useState(0);
  const [consent, setConsent] = useState(false);
  const [voiceText, setVoiceText] = useState("");
  const [recording, setRecording] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const kfs = useMemo(() => (amount > 0 ? buildKfs(amount) : null), [amount]);

  function submitScan(payload: { imageBase64?: string; mimeType?: string; voiceText?: string; sampleId?: "valid-gupta" | "fraud-xyz" }) {
    setBusy(true);
    setError(null);
    setScan(null);
    fetch("/api/scan-bill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, sampleId: payload.sampleId }),
    })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not analyze the bill.");
        return j as ScanResult;
      })
      .then((result) => {
        setScan(result);
        setAmount(result.offer.amount || 0);
        setConsent(false);
      })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const { base64, mimeType } = await fileToBase64(file);
    submitScan({ imageBase64: base64, mimeType });
  }

  function handleSampleValid() {
    const { base64, mimeType } = drawSampleBill({
      supplier: "Gupta Wholesale Kirana Store",
      total: 8500,
      lines: ["Atta 10kg x 10 ..... 3,800", "Refined oil 1L x 20 ..... 2,900", "Sugar 50kg ..... 1,800"],
    });
    submitScan({ imageBase64: base64, mimeType, sampleId: "valid-gupta" });
  }

  function handleSampleFraud() {
    const { base64, mimeType } = drawSampleBill({
      supplier: "XYZ Unknown Traders",
      total: 8500,
      lines: ["Misc goods ..... 8,500"],
      date: new Date(Date.now() - 14 * 86400000),
    });
    submitScan({ imageBase64: base64, mimeType, sampleId: "fraud-xyz" });
  }

  function handleVoiceSample(text: string) {
    setVoiceText(text);
    submitScan({ voiceText: text });
  }

  function toggleRecording() {
    if (recording) {
      recognitionRef.current?.stop();
      return;
    }
    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setError("Voice input is not supported in this browser. Please type your request instead.");
      return;
    }
    type Recognizer = {
      lang: string;
      interimResults: boolean;
      onresult: ((e: { results: { transcript: string }[][] }) => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const recognition = new (SpeechRecognitionCtor as new () => Recognizer)();
    recognition.lang = "hi-IN";
    recognition.interimResults = false;
    recognition.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript ?? "";
      setVoiceText(text);
    };
    recognition.onend = () => setRecording(false);
    recognition.onerror = () => setRecording(false);
    recognitionRef.current = recognition;
    setRecording(true);
    recognition.start();
  }

  function acceptLoan() {
    if (!scan || amount <= 0 || !consent) return;
    setBusy(true);
    setError(null);
    fetch("/api/loan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount, consent: true, billId: scan.billId }),
    })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not create the loan.");
        return j;
      })
      .then(() => {
        setScan(null);
        onLoanChanged();
      })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  }

  function cancelLoan() {
    if (!data.loan) return;
    setBusy(true);
    setError(null);
    fetch("/api/loan", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ loanId: data.loan.id }),
    })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not cancel the loan.");
      })
      .then(() => onLoanChanged())
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  }

  if (data.loan) {
    const loan = data.loan;
    return (
      <div className="space-y-4 p-4">
        <h1 className="text-lg font-bold text-paytm-navy">{t(lang, "loan")}</h1>

        <div className="card p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-paytm-navy">{t(lang, "activeLoan")}</span>
            <span className="rounded-full bg-paytm-sky px-2 py-0.5 text-[11px] font-medium text-paytm-navy">
              {loan.status}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-[11px] text-paytm-muted">{t(lang, "principal")}</p>
              <p className="font-bold text-paytm-navy">{inr(loan.principal)}</p>
            </div>
            <div>
              <p className="text-[11px] text-paytm-muted">{t(lang, "outstanding")}</p>
              <p className="font-bold text-paytm-navy">{inr(loan.outstanding)}</p>
            </div>
            <div>
              <p className="text-[11px] text-paytm-muted">{t(lang, "totalRepayable")}</p>
              <p className="font-semibold">{inr(loan.total_repayable)}</p>
            </div>
            <div>
              <p className="text-[11px] text-paytm-muted">{t(lang, "flatFee")}</p>
              <p className="font-semibold">{inr(loan.fee)}</p>
            </div>
          </div>
        </div>

        <div className="card p-4 text-xs leading-relaxed text-paytm-muted">
          <p className="mb-2 text-sm font-semibold text-paytm-navy">{t(lang, "kfsTitle")}</p>
          <p>
            <strong className="text-paytm-ink">{t(lang, "lender")}:</strong> {loan.kfs.lender}
          </p>
          <p>
            <strong className="text-paytm-ink">{t(lang, "paytmRole")}:</strong> {loan.kfs.lsp}
          </p>
          <p>
            <strong className="text-paytm-ink">Fee:</strong> {loan.kfs.flatFeePct}% flat ({inr(loan.kfs.flatFee)})
          </p>
          <p>
            <strong className="text-paytm-ink">{t(lang, "disbursal")}:</strong> {loan.kfs.disbursal}
          </p>
          <p>
            <strong className="text-paytm-ink">{t(lang, "coolingOff")}:</strong> {loan.kfs.coolingOffNote}
          </p>
        </div>

        {error && (
          <div className="card flex items-center gap-2 border border-paytm-red/30 p-3 text-xs text-paytm-red">
            <AlertTriangle size={14} /> {error}
          </div>
        )}

        <button
          onClick={cancelLoan}
          disabled={busy}
          className="card w-full p-3 text-center text-sm font-semibold text-paytm-red disabled:opacity-40"
        >
          {busy ? <Loader2 className="mx-auto animate-spin" size={16} /> : t(lang, "cancelFree")}
        </button>
        <p className="text-center text-[11px] text-paytm-muted">
          {t(lang, "coolingUntil")} {new Date(loan.cooling_off_until).toLocaleDateString("en-IN")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <h1 className="text-lg font-bold text-paytm-navy">{t(lang, "loan")}</h1>

      <div className="flex gap-2">
        <button
          onClick={() => setTab("bill")}
          className={`flex-1 rounded-xl py-2 text-sm font-semibold ${
            tab === "bill" ? "bg-paytm-navy text-white" : "card text-paytm-muted"
          }`}
        >
          {t(lang, "snap")}
        </button>
        <button
          onClick={() => setTab("voice")}
          className={`flex-1 rounded-xl py-2 text-sm font-semibold ${
            tab === "voice" ? "bg-paytm-navy text-white" : "card text-paytm-muted"
          }`}
        >
          {t(lang, "speak")}
        </button>
      </div>

      {tab === "bill" ? (
        <div className="card space-y-3 p-4">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-paytm-blue/40 p-6 text-center">
            <Upload size={22} className="text-paytm-blue" />
            <span className="text-sm font-medium text-paytm-navy">{t(lang, "snap")}</span>
            <span className="text-[11px] text-paytm-muted">{t(lang, "billHint")}</span>
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
          </label>
          <div className="grid grid-cols-1 gap-2">
            <button onClick={handleSampleValid} className="rounded-xl bg-paytm-sky p-2.5 text-xs font-semibold text-paytm-navy">
              {t(lang, "validSample")}
            </button>
            <button onClick={handleSampleFraud} className="rounded-xl bg-paytm-red/10 p-2.5 text-xs font-semibold text-paytm-red">
              {t(lang, "fraudSample")}
            </button>
          </div>
        </div>
      ) : (
        <div className="card space-y-3 p-4">
          <button
            onClick={toggleRecording}
            className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-paytm-navy text-white ${
              recording ? "mic-live" : ""
            }`}
          >
            <Mic size={24} />
          </button>
          <p className="text-center text-xs text-paytm-muted">{t(lang, "tapSpeak")}</p>
          <textarea
            value={voiceText}
            onChange={(e) => setVoiceText(e.target.value)}
            placeholder={t(lang, "voicePlaceholder")}
            className="w-full rounded-xl border border-slate-200 p-2.5 text-sm"
            rows={2}
          />
          <button
            onClick={() => handleVoiceSample("Kal subah 8,500 ka maal lena hai")}
            className="w-full rounded-xl bg-paytm-sky p-2.5 text-xs font-semibold text-paytm-navy"
          >
            {t(lang, "voiceSample")}
          </button>
          <button
            onClick={() => submitScan({ voiceText })}
            disabled={!voiceText.trim() || busy}
            className="w-full rounded-xl bg-paytm-navy p-2.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            {t(lang, "analyze")}
          </button>
        </div>
      )}

      {busy && !scan && (
        <div className="card flex items-center justify-center gap-2 p-4 text-sm text-paytm-muted">
          <Loader2 className="animate-spin" size={16} /> {t(lang, "verifying")}
        </div>
      )}

      {error && (
        <div className="card flex items-center gap-2 border border-paytm-red/30 p-3 text-xs text-paytm-red">
          <AlertTriangle size={14} /> {error}
        </div>
      )}

      {scan && (
        <>
          <div className="card p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-paytm-navy">
              <Sparkles size={15} className="text-paytm-blue" /> {t(lang, "billExtraction")}
              <span className="ml-auto text-[10px] font-normal text-paytm-muted">
                {scan.source === "gemini" ? "Gemini Vision" : "Demo analyzer"}
              </span>
            </div>
            <p className="text-sm">
              <strong>{scan.extraction.supplier}</strong> · {scan.extraction.billDate ?? "no date"}
            </p>
            {scan.extraction.items.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-paytm-muted">
                {scan.extraction.items.map((it, i) => (
                  <li key={i} className="flex justify-between">
                    <span>
                      {it.name} {it.qty ? `x${it.qty}` : ""}
                    </span>
                    <span className="tabular-nums">{it.amount != null ? inr(it.amount) : "—"}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 flex items-center justify-between text-sm font-bold text-paytm-navy">
              <span>Total</span>
              <span className="tabular-nums">{inr(scan.extraction.total)}</span>
            </p>
            <p className="mt-1 text-[11px] text-paytm-muted">
              Confidence: {Math.round(scan.extraction.confidence * 100)}%
            </p>
          </div>

          <div className="card p-4">
            <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-paytm-navy">
              <ShieldCheck size={15} className="text-paytm-green" /> {t(lang, "fraudChecks")}
            </div>
            <CheckRow label={t(lang, "duplicateCheck")} check={scan.checks.duplicate} />
            <CheckRow label={t(lang, "timestampCheck")} check={scan.checks.timestamp} />
            <CheckRow label={t(lang, "supplierCheck")} check={scan.checks.supplierGraph} />
            <CheckRow label={t(lang, "forensicsCheck")} check={scan.checks.forensics} />
          </div>

          {scan.offer.amount > 0 ? (
            <div className="card space-y-3 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-paytm-navy">
                <Banknote size={15} className="text-paytm-blue" /> {t(lang, "chooseCredit")}
              </div>
              <input
                type="range"
                min={1000}
                max={scan.offer.max}
                step={500}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full accent-[#00baf2]"
              />
              <div className="flex items-center justify-between text-sm">
                <span className="text-paytm-muted">₹1,000</span>
                <span className="text-xl font-bold tabular-nums text-paytm-navy">{inr(amount)}</span>
                <span className="text-paytm-muted">{inr(scan.offer.max)}</span>
              </div>

              {kfs && (
                <div className="rounded-xl bg-paytm-bg p-3 text-xs leading-relaxed">
                  <p className="mb-1 text-sm font-semibold text-paytm-navy">{t(lang, "kfsTitle")}</p>
                  <p>
                    <strong>Lender:</strong> {kfs.lender}
                  </p>
                  <p>
                    <strong>Paytm&apos;s role:</strong> {kfs.lsp}
                  </p>
                  <p>
                    <strong>Principal:</strong> {inr(kfs.principal)}
                  </p>
                  <p>
                    <strong>Flat fee ({kfs.flatFeePct}%):</strong> {inr(kfs.flatFee)}
                  </p>
                  <p>
                    <strong>Total repayable:</strong> {inr(kfs.totalRepayable)}
                  </p>
                  <p>
                    <strong>APR:</strong> {kfs.apr}%
                  </p>
                  <p>
                    <strong>Tenure:</strong> {kfs.expectedTenureDays} days expected, {kfs.maxTenureDays} days max
                  </p>
                  <p>
                    <strong>Repayment:</strong> {kfs.repayment}
                  </p>
                  <p>
                    <strong>Disbursal:</strong> {kfs.disbursal}
                  </p>
                  <p>
                    <strong>{t(lang, "coolingOff")}:</strong> {kfs.coolingOffNote}
                  </p>
                  <p>
                    <strong>Grievance:</strong> {kfs.grievance}
                  </p>
                </div>
              )}

              <label className="flex items-start gap-2 text-xs text-paytm-muted">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5"
                />
                {t(lang, "consent")}
              </label>

              <button
                onClick={acceptLoan}
                disabled={!consent || busy}
                className="w-full rounded-xl bg-paytm-navy p-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                {busy ? <Loader2 className="mx-auto animate-spin" size={16} /> : t(lang, "accept")}
              </button>
            </div>
          ) : (
            <div className="card flex items-center gap-2 border border-paytm-red/30 p-3 text-xs text-paytm-red">
              <AlertTriangle size={14} /> {scan.rejectionReason || t(lang, "fraudRejected")}
            </div>
          )}
        </>
      )}
    </div>
  );
}
