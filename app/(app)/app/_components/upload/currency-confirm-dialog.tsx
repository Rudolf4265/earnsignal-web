"use client";

import { buttonClassName } from "@/src/components/ui/button";
import { platformDisplayName } from "@/src/lib/report/report-narrative";

type CurrencyConfirmDialogProps = {
  /** The sources whose file states no currency, as the API names them. Null keeps the dialog closed. */
  sources: string[] | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
};

export function currencySourceNames(sources: string[]): string {
  const names = sources.map((source) => (source === "other" ? "brand deals" : platformDisplayName(source)));
  return names.length <= 1 ? (names[0] ?? "One of your") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Some exports carry amounts without saying which currency they are in. The
 * report is in US dollars, so the creator is asked instead of it being assumed.
 */
export default function CurrencyConfirmDialog({ sources, busy, error, onClose, onConfirm }: CurrencyConfirmDialogProps) {
  if (!sources) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 px-4 py-6 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="currency-confirm-title"
        className="w-full max-w-lg rounded-[1.75rem] border border-white/10 bg-[linear-gradient(155deg,rgba(10,21,44,0.98),rgba(12,28,59,0.98),rgba(8,17,35,0.99))] p-6 shadow-[0_28px_90px_-38px_rgba(15,23,42,0.95)] sm:p-7"
        data-testid="currency-confirm-dialog"
      >
        <h2 id="currency-confirm-title" className="text-2xl font-semibold text-white">
          Are these amounts in US dollars?
        </h2>
        <p className="mt-3 text-sm leading-6 text-slate-300">
          Your {currencySourceNames(sources)} {sources.length > 1 ? "files do" : "file does"} not say which currency the amounts are in.
          Reports are in US dollars, and EarnSigma does not convert currencies.
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          If they are in another currency, go back and leave {sources.length > 1 ? "those sources" : "that source"} out.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            data-testid="currency-confirm-usd"
            disabled={busy}
            onClick={onConfirm}
            className={buttonClassName({ variant: "primary", className: "rounded-xl px-4 disabled:cursor-not-allowed disabled:opacity-60" })}
          >
            {busy ? "Starting..." : "Yes, US dollars"}
          </button>
          <button
            type="button"
            data-testid="currency-confirm-back"
            disabled={busy}
            onClick={onClose}
            className={buttonClassName({ variant: "secondary", className: "rounded-xl border-white/10 bg-white/[0.05] px-4 text-slate-200" })}
          >
            Go back
          </button>
        </div>
        {error ? (
          <p className="mt-4 text-sm text-rose-300" data-testid="currency-confirm-error">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
