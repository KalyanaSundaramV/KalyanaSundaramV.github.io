import { useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';

interface SmsEvent {
  id: string;
  merchant: string;
  category: string;
  amount: number;
  confidence: number;
  isCardRepayment?: boolean;
}

const SAMPLE_SMS_EVENTS: SmsEvent[] = [
  { id: 'e1', merchant: 'HDFC Card · Grocery & Dining', category: 'Living', amount: 12450, confidence: 98 },
  { id: 'e2', merchant: 'Axis EMI · Laptop 04/12', category: 'EMI', amount: 8900, confidence: 99 },
  {
    id: 'e3',
    merchant: 'HDFC Credit Card Bill Payment',
    category: 'Repayment',
    amount: 12450,
    confidence: 97,
    isCardRepayment: true,
  },
  { id: 'e4', merchant: 'BESCOM Electricity Auto-Debit', category: 'Utilities', amount: 2650, confidence: 96 },
];

export function LedgerPulseDemo() {
  const [deduplicateRepayments, setDeduplicateRepayments] = useState(true);
  const [activeSurface, setActiveSurface] = useState<'overview' | 'obligations'>('overview');

  const rawTotal = SAMPLE_SMS_EVENTS.reduce((sum, item) => sum + item.amount, 0);
  const effectiveTotal = SAMPLE_SMS_EVENTS.filter(
    (item) => !(deduplicateRepayments && item.isCardRepayment)
  ).reduce((sum, item) => sum + item.amount, 0);

  const monthlyBudget = 40000;
  const usagePercent = Math.min(100, Math.round((effectiveTotal / monthlyBudget) * 100));
  const strokeDashoffset = 251.2 - (251.2 * usagePercent) / 100;

  return (
    <div className="neo-stage rounded-2xl border border-[#CBD5E1] p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#1D4ED8]">
            Interactive UI Craft Demonstration
          </p>
          <h4 className="mt-1 font-display text-lg font-bold text-[#0F172A]">
            Neomorphic / Skeuomorphic Surfaces &amp; Micro-Animations
          </h4>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-pressed={activeSurface === 'overview'}
            onClick={() => setActiveSurface('overview')}
            className="neo-button rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0F172A] whitespace-nowrap shrink-0"
          >
            SMS Parser Feed
          </button>
          <button
            type="button"
            data-pressed={activeSurface === 'obligations'}
            onClick={() => setActiveSurface('obligations')}
            className="neo-button rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0F172A] whitespace-nowrap shrink-0"
          >
            Runway &amp; Debt
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-12">
        {/* Recessed Skeuomorphic Circular Budget Gauge */}
        <div className="neo-raised flex flex-col items-center justify-center rounded-2xl p-5 md:col-span-5">
          <div className="neo-inset relative flex h-36 w-36 items-center justify-center rounded-full">
            <svg className="h-32 w-32 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
              <circle
                cx="48"
                cy="48"
                r="40"
                fill="none"
                stroke="#CBD5E1"
                strokeWidth="7"
              />
              <circle
                cx="48"
                cy="48"
                r="40"
                fill="none"
                stroke={deduplicateRepayments ? '#2563EB' : '#B45309'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray="251.2"
                strokeDashoffset={strokeDashoffset}
                style={{
                  transition: 'stroke-dashoffset 220ms cubic-bezier(0.16, 1, 0.3, 1), stroke 180ms ease',
                }}
              />
            </svg>
            <div className="absolute text-center">
              <p className="font-mono text-2xl font-bold text-[#0F172A] tabular-nums">
                {usagePercent}%
              </p>
              <p className="text-[11px] font-medium text-[#64748B]">of ₹40k cap</p>
            </div>
          </div>

          <p className="mt-4 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
            ₹{effectiveTotal.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 text-center text-xs text-[#475569]">
            {deduplicateRepayments
              ? `Saved ₹${(rawTotal - effectiveTotal).toLocaleString('en-IN')} from double-counted card repayment`
              : 'Naive SMS sum (includes card repayment twice)'}
          </p>
        </div>

        {/* Right Interactive Controls & Tactile Feed */}
        <div className="flex flex-col justify-between gap-4 md:col-span-7">
          <div className="neo-raised rounded-2xl p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0F172A]">
                  Repayment De-Duplication Engine
                </p>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Separates credit-card bill settlements from original card purchases.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={deduplicateRepayments}
                aria-label="Toggle credit-card repayment de-duplication"
                onClick={() => setDeduplicateRepayments((v) => !v)}
                data-pressed={deduplicateRepayments}
                className="neo-button inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0F172A] whitespace-nowrap shrink-0"
              >
                <Check
                  className={`h-3.5 w-3.5 transition-opacity ${
                    deduplicateRepayments ? 'text-[#2563EB] opacity-100' : 'opacity-30'
                  }`}
                  aria-hidden="true"
                />
                {deduplicateRepayments ? 'De-dup Active' : 'Raw Sum'}
              </button>
            </div>
          </div>

          <div className="neo-raised rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-semibold text-[#0F172A]">
                {activeSurface === 'overview'
                  ? 'Parsed On-Device SMS Ledger'
                  : 'Zero-Debt & Runway Projection'}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#0F172A]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                0 Internet Permissions
              </span>
            </div>

            {activeSurface === 'overview' ? (
              <div className="mt-3 divide-y divide-[#CBD5E1]/70">
                {SAMPLE_SMS_EVENTS.map((ev) => {
                  const excluded = deduplicateRepayments && ev.isCardRepayment;
                  return (
                    <div
                      key={ev.id}
                      className={`flex items-center justify-between py-2 text-xs transition-opacity duration-150 ${
                        excluded ? 'opacity-45 line-through' : 'opacity-100'
                      }`}
                    >
                      <div>
                        <p className="font-medium text-[#0F172A]">{ev.merchant}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {ev.category} · {ev.confidence}% parser confidence
                          {ev.isCardRepayment ? ' · Repayment excluded' : ''}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                        ₹{ev.amount.toLocaleString('en-IN')}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <div className="neo-inset rounded-xl p-3">
                    <p className="text-[11px] text-[#64748B]">Monthly EMI</p>
                    <p className="mt-1 font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                      ₹8,900
                    </p>
                  </div>
                  <div className="neo-inset rounded-xl p-3">
                    <p className="text-[11px] text-[#64748B]">Cash Runway</p>
                    <p className="mt-1 font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                      {deduplicateRepayments ? '7.4 mos' : '4.9 mos'}
                    </p>
                  </div>
                  <div className="neo-inset rounded-xl p-3">
                    <p className="text-[11px] text-[#64748B]">Zero-Debt ETA</p>
                    <p className="mt-1 font-mono text-sm font-bold text-[#1D4ED8] tabular-nums">
                      8 Months
                    </p>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-[#475569]">
                  Exportable offline to Markdown and PDF reports with Android Auto Backup disabled
                  and explicit SMS read disclosure.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
