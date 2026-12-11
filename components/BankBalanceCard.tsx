"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff, Landmark, LockKeyhole, Plus, ShieldCheck, X } from "lucide-react";
import type { Merchant } from "@/lib/types";
import { inr } from "@/lib/format";

type BankInfo = { name: string; last4: string };

export default function BankBalanceCard({ merchant, onUpdated }: { merchant: Merchant; onUpdated: () => void }) {
  const [linked, setLinked] = useState(Boolean(merchant.bank_name && merchant.bank_last4));
  const [bank, setBank] = useState<BankInfo | null>(merchant.bank_name && merchant.bank_last4 ? { name: merchant.bank_name, last4: merchant.bank_last4 } : null);
  const [modal, setModal] = useState<"add" | "verify" | null>(null);
  const [bankName, setBankName] = useState("State Bank of India");
  const [last4, setLast4] = useState(""); const [opening, setOpening] = useState("24500");
  const [setupCode, setSetupCode] = useState(""); const [code, setCode] = useState("");
  const [balance, setBalance] = useState<number | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState("");

  useEffect(() => { fetch("/api/bank", { cache: "no-store" }).then(r=>r.ok?r.json():null).then(data=>{if(data){setLinked(data.linked);if(data.bank?.bank_name)setBank({name:data.bank.bank_name,last4:data.bank.bank_last4});}}).catch(()=>{}); }, []);

  async function addBank(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { const response=await fetch("/api/bank",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"add",bankName,last4,initialBalance:Number(opening),demoPin:setupCode})}); const result=await response.json(); if(!response.ok)throw new Error(result.error||"Could not save demo bank profile."); setBank(result.bank);setLinked(true);setBalance(null);setModal(null);setLast4("");setSetupCode("");onUpdated(); }
    catch(e){setError(e instanceof Error?e.message:"Could not save bank profile.");} finally{setBusy(false);}
  }

  async function checkBalance() {
    if(code.length!==4)return;setBusy(true);setError("");
    try { const response=await fetch("/api/bank",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"check",demoPin:code})}); const result=await response.json(); if(!response.ok)throw new Error(result.error||"Verification failed."); setBalance(result.balance);setBank(result.bank);setLinked(true);setModal(null);setCode(""); }
    catch(e){setError(e instanceof Error?e.message:"Verification failed.");setCode("");} finally{setBusy(false);}
  }

  async function addSale(event: React.FormEvent) {
    event.preventDefault();setBusy(true);setError("");
    try { const response=await fetch("/api/sales",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({amount:500})}); const result=await response.json();if(!response.ok)throw new Error(result.error||"Could not record demo payment.");setBalance(result.bankBalance);onUpdated(); }
    catch(e){setError(e instanceof Error?e.message:"Payment failed.");}finally{setBusy(false);}
  }

  return <>
    <section className="rounded-2xl bg-gradient-to-br from-[#002970] via-[#063b8d] to-[#007bb5] p-4 text-white shadow-lg shadow-blue-100">
      <div className="flex items-center justify-between"><div className="flex items-center gap-2"><span className="grid size-9 place-items-center rounded-xl bg-white/15"><Landmark size={19}/></span><div><p className="text-sm font-bold">Bank account & balance</p><p className="text-[10px] text-white/65">Demo bank profile</p></div></div><ShieldCheck size={19} className="text-[#6ce2ff]"/></div>
      <div className="mt-4 flex items-end justify-between"><div><p className="text-[11px] text-white/65">{linked&&bank?bank.name:"No bank profile added"}</p><p className="mt-1 text-sm font-semibold tracking-wider">{linked&&bank?`•••• ${bank.last4}`:"Add a demo account profile"}</p></div><div className="text-right"><p className="text-[10px] text-white/65">Demo available balance</p><p className="mt-1 text-xl font-extrabold tabular-nums">{balance===null?"₹ ••••••":inr(balance)}</p></div></div>
      <button onClick={()=>{setError("");setModal(linked?"verify":"add");}} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-white px-3 py-2.5 text-xs font-bold text-[#002970]">{linked?<><Eye size={15}/> Check Balance</>:<><Plus size={15}/> Add Bank Account</>}</button>
      {balance!==null&&<button onClick={()=>setBalance(null)} className="mt-2 flex w-full items-center justify-center gap-1 text-[10px] text-white/70"><EyeOff size={12}/> Hide balance</button>}
    </section>
    {linked&&<form onSubmit={addSale} className="mt-3 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm"><p className="text-xs font-bold text-[#002970]">Incoming customer QR payment</p><button disabled={busy} className="mt-2 w-full rounded-xl bg-[#00baf2] px-4 py-2.5 text-xs font-bold text-[#002970] disabled:opacity-50">{busy?"Processing…":"Simulate ₹500 QR payment"}</button><p className="mt-1 text-[10px] text-slate-400">Persists daily sales, updates the demo balance and applies any active loan repayment.</p></form>}
    {error&&!modal&&<p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
    {modal&&<div className="fixed inset-0 z-[70] flex items-end justify-center bg-[#001b4d]/65 p-0 sm:items-center sm:p-4"><div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
      <div className="mb-4 flex items-center justify-between"><div><p className="text-lg font-extrabold text-[#002970]">{modal==="add"?"Add demo bank profile":"Verify to check balance"}</p><p className="text-xs text-slate-500">{modal==="add"?"This prototype does not connect to a real bank.":`${bank?.name??"Bank"} ···· ${bank?.last4??""}`}</p></div><button onClick={()=>{setModal(null);setError("");setCode("");}} className="rounded-full bg-slate-100 p-2"><X size={18}/></button></div>
      {modal==="add"?<form onSubmit={addBank} className="space-y-3"><label className="block text-xs font-semibold text-[#002970]">Bank<select value={bankName} onChange={e=>setBankName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm font-normal">{["State Bank of India","HDFC Bank","ICICI Bank","Axis Bank","Punjab National Bank","Bank of Baroda","Kotak Mahindra Bank","Other"].map(name=><option key={name}>{name}</option>)}</select></label><label className="block text-xs font-semibold text-[#002970]">Demo account suffix (last 4 digits only)<input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={last4} onChange={e=>setLast4(e.target.value.replace(/\D/g,"").slice(0,4))} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm font-normal" placeholder="4821"/></label><label className="block text-xs font-semibold text-[#002970]">Opening demo balance (₹)<input required type="number" min="0" value={opening} onChange={e=>setOpening(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm font-normal"/></label><label className="block text-xs font-semibold text-[#002970]">Set 4-digit app verification code<input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={setupCode} onChange={e=>setSetupCode(e.target.value.replace(/\D/g,"").slice(0,4))} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm tracking-[.5em]" placeholder="••••"/></label><p className="rounded-xl bg-sky-50 p-3 text-[11px] leading-relaxed text-sky-900">Demo simulation only. No real account number, IFSC or bank credential is collected. Never enter your real UPI PIN.</p>{error&&<p role="alert" className="text-xs text-red-600">{error}</p>}<button disabled={busy} className="w-full rounded-xl bg-[#00baf2] p-3 font-bold text-[#002970] disabled:opacity-50">{busy?"Saving…":"Save demo bank profile"}</button></form>:<div><div className="mb-4 flex justify-center gap-3">{[0,1,2,3].map(i=><span key={i} className={`grid size-11 place-items-center rounded-xl border text-xl ${code.length>i?"border-[#00baf2] bg-sky-50 text-[#002970]":"border-slate-200 text-transparent"}`}>●</span>)}</div><div className="mx-auto grid max-w-[280px] grid-cols-3 gap-2">{[1,2,3,4,5,6,7,8,9,"clear",0,"back"].map(key=><button type="button" key={key} onClick={()=>{setError("");if(key==="clear")setCode("");else if(key==="back")setCode(v=>v.slice(0,-1));else if(code.length<4)setCode(v=>v+String(key));}} className="h-14 rounded-xl bg-slate-50 text-lg font-semibold text-[#002970] active:bg-sky-100">{key==="clear"?"Clear":key==="back"?"⌫":key}</button>)}</div><p className="mt-3 flex items-center justify-center gap-1 text-center text-[10px] text-slate-500"><LockKeyhole size={12}/> App verification code only · Not a UPI PIN</p>{error&&<p role="alert" className="mt-2 text-center text-xs text-red-600">{error}</p>}<button onClick={checkBalance} disabled={code.length!==4||busy} className="mt-4 w-full rounded-xl bg-[#002970] p-3 font-bold text-white disabled:opacity-40">{busy?"Verifying…":"Verify & check balance"}</button></div>}
    </div></div>}
  </>;
}