"use client";

import { Suspense } from "react";
import { notFound, useSearchParams } from "next/navigation";

import { TaxWorksheetView } from "@/src/components/tax/tax-worksheet";
import { TAX_WORKSHEET_ENABLED } from "@/src/lib/features";

/**
 * Tax worksheet for your accountant.
 *
 * Until 2026-12-28 this page was a "Tax forecast, coming soon" teaser with a
 * blurred mock of invented figures and a lock reading "Unlocks after your
 * first report", which nothing unlocked. It promised "exactly what you owe"
 * and "the amount due" at each deadline. The worksheet promises neither: it is
 * an estimate for the creator's own accountant to review, US only, with no
 * default rate (RJ, 2026-12-28).
 */
function TaxWorksheetForReport() {
  const reportId = useSearchParams().get("report_id");
  return <TaxWorksheetView reportId={reportId} />;
}

export default function TaxPage() {
  if (!TAX_WORKSHEET_ENABLED) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold text-white">Tax worksheet for your accountant</h1>
          <span className="rounded-full border border-brand-accent-teal/30 bg-brand-accent-teal/10 px-3 py-1 text-xs font-semibold text-teal-300">
            Estimated tax
          </span>
        </div>
        <p className="max-w-3xl text-sm leading-7 text-slate-300">
          For creators who pay tax in the United States. It starts from the income in your report, takes a few figures only you
          know, and lays out the arithmetic line by line so your accountant can check it.
        </p>
      </section>

      <Suspense fallback={null}>
        <TaxWorksheetForReport />
      </Suspense>
    </div>
  );
}
