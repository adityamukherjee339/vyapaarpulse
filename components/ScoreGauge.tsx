"use client";

import type { ScoreBreakdown } from "@/lib/types";

export default function ScoreGauge({ score }: { score: ScoreBreakdown }) {
  const pct = (score.score - 300) / 600;
  const r = 70;
  const c = Math.PI * r; // half circle length
  const color = pct > 0.66 ? "#21c17a" : pct > 0.4 ? "#00baf2" : "#f5a524";

  return (
    <div className="relative mx-auto w-[200px]">
      <svg viewBox="0 0 180 100" className="w-full">
        <path d="M 20 90 A 70 70 0 0 1 160 90" fill="none" stroke="#e6edf5" strokeWidth="14" strokeLinecap="round" />
        <path
          d="M 20 90 A 70 70 0 0 1 160 90"
          fill="none"
          stroke={color}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 900ms ease" }}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className="text-3xl font-bold text-paytm-navy leading-none">{score.score}</div>
        <div className="mt-1 text-xs font-medium text-paytm-muted">{score.band} · 300–900</div>
      </div>
    </div>
  );
}
