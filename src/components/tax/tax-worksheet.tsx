"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { buttonClassName } from "@/src/components/ui/button";
import { isApiError } from "@/src/lib/api/client";
import {
  bodyFromForm,
  deleteTaxWorksheetInputs,
  EMPTY_TAX_WORKSHEET_FORM,
  fetchTaxWorksheet,
  fetchTaxWorksheetPdf,
  formFromInputs,
  saveTaxWorksheetInputs,
  type TaxWorksheet,
  type TaxWorksheetForm,
} from "@/src/lib/api/tax";

/**
 * The tax worksheet for a creator's accountant.
 *
 * It prints what the backend sends: every figure and every sentence about tax
 * is the backend's. The only words written here are the form's labels and the
 * states around the worksheet (loading, not on this plan, not set up).
 */

const panelClassName = "rounded-[1.75rem] border border-white/8 bg-white/[0.02] p-5 sm:p-6";
const inputClassName =
  "w-full rounded-lg border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-brand-accent-teal/50 focus:outline-none focus:ring-1 focus:ring-brand-accent-teal/40";
const tableClassName = "min-w-full divide-y divide-white/8 text-sm";

type LoadState = "loading" | "loaded" | "not_on_plan" | "error";

function Disclaimer({ text }: { text: string }) {
  return (
    <section
      className="rounded-2xl border border-brand-accent-teal/20 bg-brand-accent-teal/[0.06] p-4"
      data-testid="tax-worksheet-disclaimer"
    >
      <p className="text-sm font-semibold text-white">Read this first</p>
      <p className="mt-1 text-sm leading-6 text-slate-300">{text}</p>
    </section>
  );
}

function Field({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-white">
        {label}
      </label>
      {children}
      {help ? <p className="text-xs leading-5 text-slate-400">{help}</p> : null}
      {error ? (
        <p className="text-xs text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function TaxWorksheetView({ reportId = null }: { reportId?: string | null }) {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [worksheet, setWorksheet] = useState<TaxWorksheet | null>(null);
  const [form, setForm] = useState<TaxWorksheetForm>({ ...EMPTY_TAX_WORKSHEET_FORM });
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof TaxWorksheetForm, string>>>({});
  const [usConfirmed, setUsConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const show = useCallback((next: TaxWorksheet) => {
    setWorksheet(next);
    setForm(formFromInputs(next.inputs));
    setFormErrors({});
    setLoadState("loaded");
  }, []);

  const fail = useCallback((error: unknown, fallback: string) => {
    if (isApiError(error) && error.status === 403) {
      setLoadState("not_on_plan");
      return;
    }
    setActionError(isApiError(error) && error.message ? error.message : fallback);
  }, []);

  useEffect(() => {
    let active = true;
    fetchTaxWorksheet(reportId)
      .then((next) => {
        if (active) show(next);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isApiError(error) && error.status === 403) {
          setLoadState("not_on_plan");
        } else {
          setLoadState("error");
        }
      });
    return () => {
      active = false;
    };
  }, [reportId, show]);

  const save = useCallback(
    async (nextForm: TaxWorksheetForm) => {
      const result = bodyFromForm(nextForm);
      if (!result.ok) {
        setFormErrors(result.errors);
        return;
      }
      setBusy(true);
      setActionError(null);
      try {
        show(await saveTaxWorksheetInputs(result.body, reportId));
      } catch (error) {
        fail(error, "Your figures could not be saved. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [fail, reportId, show],
  );

  const forget = useCallback(async () => {
    setBusy(true);
    setActionError(null);
    try {
      await deleteTaxWorksheetInputs();
      setUsConfirmed(false);
      show(await fetchTaxWorksheet(reportId));
    } catch (error) {
      fail(error, "Your figures could not be removed. Try again.");
    } finally {
      setBusy(false);
    }
  }, [fail, reportId, show]);

  const downloadPdf = useCallback(async () => {
    setBusy(true);
    setActionError(null);
    try {
      const blob = await fetchTaxWorksheetPdf(reportId);
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download = `EarnSigma-tax-worksheet-${worksheet?.tax_year ?? ""}.pdf`;
        link.rel = "noopener";
        document.body.appendChild(link);
        link.click();
        link.remove();
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      fail(error, "The PDF could not be downloaded. Try again.");
    } finally {
      setBusy(false);
    }
  }, [fail, reportId, worksheet?.tax_year]);

  if (loadState === "loading") {
    return (
      <section className={panelClassName} data-testid="tax-worksheet-loading">
        <p className="text-sm text-slate-400">Working out your worksheet…</p>
      </section>
    );
  }

  if (loadState === "not_on_plan") {
    return (
      <section className={panelClassName} data-testid="tax-worksheet-not-on-plan">
        <h2 className="text-lg font-semibold text-white">The tax worksheet comes with a Report or Pro plan</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
          It starts from the income in your report, so it is part of the paid report and of Pro. It is not on the free plan.
        </p>
        <Link href="/app/billing" className={buttonClassName({ variant: "primary", className: "mt-4 rounded-xl" })}>
          See plans
        </Link>
      </section>
    );
  }

  if (loadState === "error" || !worksheet) {
    return (
      <section className={panelClassName} data-testid="tax-worksheet-error">
        <h2 className="text-lg font-semibold text-white">The worksheet could not be loaded</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">Nothing was changed. Reload the page to try again.</p>
      </section>
    );
  }

  if (worksheet.status === "no_report" || worksheet.status === "unavailable") {
    return (
      <div className="space-y-5">
        <section className={panelClassName} data-testid={`tax-worksheet-${worksheet.status.replace("_", "-")}`}>
          <p className="text-sm leading-6 text-slate-200">{worksheet.message}</p>
          {worksheet.status === "no_report" ? (
            <Link href="/app/data" className={buttonClassName({ variant: "primary", className: "mt-4 rounded-xl" })}>
              Go to your data
            </Link>
          ) : null}
        </section>
        <Disclaimer text={worksheet.disclaimer} />
      </div>
    );
  }

  if (worksheet.status === "not_set_up") {
    return (
      <div className="space-y-5">
        <Disclaimer text={worksheet.disclaimer} />
        <section className={panelClassName} data-testid="tax-worksheet-not-set-up">
          <p className="text-sm leading-6 text-slate-200">{worksheet.message}</p>
          <label className="mt-4 flex items-start gap-3 text-sm text-white">
            <input
              type="checkbox"
              checked={usConfirmed}
              onChange={(event) => setUsConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-white/20 bg-white/[0.05]"
            />
            <span>I pay tax in the United States.</span>
          </label>
          <button
            type="button"
            disabled={!usConfirmed || busy}
            onClick={() => void save({ ...EMPTY_TAX_WORKSHEET_FORM })}
            className={buttonClassName({
              variant: "primary",
              className: "mt-4 rounded-xl disabled:border-white/10 disabled:bg-white/[0.08] disabled:text-slate-500",
            })}
          >
            Work out my worksheet
          </button>
          {actionError ? (
            <p className="mt-3 text-sm text-rose-300" role="alert">
              {actionError}
            </p>
          ) : null}
        </section>
      </div>
    );
  }

  const upcoming = worksheet.next_payment ?? null;
  const months = worksheet.income?.months ?? [];
  const showMonths = months.length > 0 && worksheet.income?.months_replaced_by_typed_total !== true;

  // The figures only the creator knows come first: with none typed, the worksheet below is incomplete.
  const figuresForm = (
      <section className={panelClassName} data-testid="tax-worksheet-form">
        <h2 className="text-lg font-semibold text-white">Your figures</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-400">
          Only you know these. Leave a box empty and the worksheet says it was not entered. Nothing here has a default.
        </p>
        <form
          className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save(form);
          }}
        >
          <div className="space-y-2 md:col-span-2">
            <p className="text-sm font-medium text-white">Business expenses for {worksheet.tax_year}</p>
            <div className="flex flex-wrap gap-4 text-sm text-slate-200">
              {(
                [
                  ["none", "Not entered"],
                  ["amount", "A dollar amount"],
                  ["share", "A share of income"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="tax-expenses-form"
                    checked={form.expensesForm === value}
                    onChange={() => setForm((current) => ({ ...current, expensesForm: value }))}
                  />
                  {label}
                </label>
              ))}
            </div>
            {form.expensesForm === "amount" ? (
              <Field id="tax-expenses-amount" label="Expenses, in dollars" error={formErrors.expensesAmount}>
                <input
                  id="tax-expenses-amount"
                  inputMode="decimal"
                  placeholder="e.g. 3000"
                  value={form.expensesAmount}
                  onChange={(event) => setForm((current) => ({ ...current, expensesAmount: event.target.value }))}
                  className={inputClassName}
                />
              </Field>
            ) : null}
            {form.expensesForm === "share" ? (
              <Field id="tax-expenses-percent" label="Expenses, as a percentage of income" error={formErrors.expensesPercent}>
                <input
                  id="tax-expenses-percent"
                  inputMode="decimal"
                  placeholder="e.g. 15"
                  value={form.expensesPercent}
                  onChange={(event) => setForm((current) => ({ ...current, expensesPercent: event.target.value }))}
                  className={inputClassName}
                />
              </Field>
            ) : null}
          </div>
  
          <Field
            id="tax-income-tax-percent"
            label="Income-tax rate, as a percentage of profit"
            help="Your accountant can give you this. It is a share of your profit, not your tax bracket."
            error={formErrors.incomeTaxPercent}
          >
            <input
              id="tax-income-tax-percent"
              inputMode="decimal"
              placeholder="Not entered"
              value={form.incomeTaxPercent}
              onChange={(event) => setForm((current) => ({ ...current, incomeTaxPercent: event.target.value }))}
              className={inputClassName}
            />
          </Field>
  
          <Field
            id="tax-other-income"
            label={`Other income so far in ${worksheet.tax_year}, in dollars`}
            help="Income that is in none of your uploads: ad revenue, platform payouts, anything else. Added to what your report shows."
            error={formErrors.otherIncomeToDate}
          >
            <input
              id="tax-other-income"
              inputMode="decimal"
              placeholder="Not entered"
              value={form.otherIncomeToDate}
              onChange={(event) => setForm((current) => ({ ...current, otherIncomeToDate: event.target.value }))}
              className={inputClassName}
            />
          </Field>
  
          <Field
            id="tax-year-to-date"
            label={`All your income so far in ${worksheet.tax_year}, in dollars`}
            help="If you know the total, type it. It replaces what your report and deals file show for the months so far."
            error={formErrors.yearToDateIncome}
          >
            <input
              id="tax-year-to-date"
              inputMode="decimal"
              placeholder="Not entered"
              value={form.yearToDateIncome}
              onChange={(event) => setForm((current) => ({ ...current, yearToDateIncome: event.target.value }))}
              className={inputClassName}
            />
          </Field>
  
          <label className="flex items-start gap-3 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={form.fillUnknownMonths}
              onChange={(event) => setForm((current) => ({ ...current, fillUnknownMonths: event.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-white/20 bg-white/[0.05]"
            />
            <span>Fill months with no data at my current monthly figure.</span>
          </label>
  
          <div className="flex flex-wrap items-center gap-4 md:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className={buttonClassName({ variant: "primary", className: "rounded-xl" })}
              data-testid="tax-worksheet-save"
            >
              Update the worksheet
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void forget()}
              className="text-sm font-medium text-rose-400/70 underline underline-offset-4 transition hover:text-rose-300"
            >
              Remove my figures
            </button>
            {actionError ? (
              <p className="text-sm text-rose-300" role="alert">
                {actionError}
              </p>
            ) : null}
          </div>
        </form>
      </section>
  );

  return (
    <div className="space-y-5" data-testid="tax-worksheet-ready">
      <Disclaimer text={worksheet.disclaimer} />

      {worksheet.headline ? (
        <section className={panelClassName} data-testid="tax-worksheet-headline">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">{worksheet.headline.label}</p>
          <p className="mt-2 text-[2.4rem] font-semibold leading-none tracking-[-0.04em] text-white">{worksheet.headline.value}</p>
          <p className="mt-2 text-sm text-slate-300">{worksheet.headline.detail}</p>
          <p className="mt-3 text-xs text-slate-400">
            Worked out on {worksheet.as_of_label}
            {worksheet.report?.month_label ? ` from your ${worksheet.report.month_label} report` : ""}, for tax year {worksheet.tax_year}.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void downloadPdf()}
              className={buttonClassName({ variant: "primary", className: "rounded-xl" })}
              data-testid="tax-worksheet-download"
            >
              Download the PDF for my accountant
            </button>
          </div>
        </section>
      ) : null}

      {figuresForm}

      {(worksheet.groups ?? []).map((group) => (
        <section key={group.heading} className={panelClassName} data-testid="tax-worksheet-group">
          <h2 className="text-lg font-semibold text-white">{group.heading}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className={tableClassName}>
              <tbody className="divide-y divide-white/8">
                {group.rows.map((row) => (
                  <tr key={row.key} data-testid={`tax-worksheet-row-${row.key}`}>
                    <td className="py-3 pr-4 align-top text-slate-200">
                      {row.label}
                      {row.note ? <span className="mt-1 block text-xs leading-5 text-slate-400">{row.note}</span> : null}
                    </td>
                    <td className="whitespace-nowrap py-3 text-right align-top font-semibold text-white">{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {worksheet.rule_of_thumb && worksheet.rule_of_thumb.checks.length > 0 ? (
        <section className={panelClassName} data-testid="tax-worksheet-rule-of-thumb">
          <h2 className="text-lg font-semibold text-white">{worksheet.rule_of_thumb.heading}</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">{worksheet.rule_of_thumb.intro}</p>
          <div className="mt-3 overflow-x-auto">
            <table className={tableClassName}>
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  <th className="py-2 pr-4" />
                  <th className="py-2 pr-4 text-right">Amount</th>
                  <th className="py-2 pr-4 text-right">Left after self-employment tax</th>
                  <th className="py-2 text-right">Income-tax rate that covers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {worksheet.rule_of_thumb.checks.map((check) => (
                  <tr key={check.label} data-testid="tax-worksheet-check">
                    <td className="py-3 pr-4 text-slate-200">
                      {check.label}
                      {check.verdict ? (
                        <span
                          className={`mt-1 block text-xs leading-5 ${check.covers_chosen_rate ? "text-teal-300" : "text-amber-300"}`}
                        >
                          {check.verdict}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 pr-4 text-right text-white">{check.amount_label}</td>
                    <td className="py-3 pr-4 text-right text-white">{check.left_for_income_tax_label}</td>
                    <td className="py-3 text-right text-white">{check.income_tax_rate_covered_label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {upcoming ? (
        <section className={panelClassName} data-testid="tax-worksheet-next-payment">
          <h2 className="text-lg font-semibold text-white">Next IRS estimated-payment date</h2>
          <p className="mt-2 text-sm leading-6 text-slate-200">
            {upcoming.due_label}, for income from {upcoming.period_label} (payment {upcoming.number} of 4 for tax year{" "}
            {upcoming.tax_year}).
          </p>
          {upcoming.period_note ? <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">{upcoming.period_note}</p> : null}
          {upcoming.note ? <p className="mt-2 max-w-3xl text-xs leading-5 text-slate-400">{upcoming.note}</p> : null}
        </section>
      ) : null}

      {showMonths ? (
        <section className={panelClassName} data-testid="tax-worksheet-months">
          <h2 className="text-lg font-semibold text-white">Income by month</h2>
          <div className="mt-3 overflow-x-auto">
            <table className={tableClassName}>
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  <th className="py-2 pr-4">Month</th>
                  <th className="py-2 pr-4 text-right">Subscriptions</th>
                  <th className="py-2 pr-4">Where it came from</th>
                  <th className="py-2 pr-4 text-right">Deals received</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {months.map((month) => (
                  <tr key={month.month} data-testid="tax-worksheet-month">
                    <td className="py-2.5 pr-4 text-slate-200">{month.label}</td>
                    <td className="py-2.5 pr-4 text-right text-white">{formatDollars(month.subscriptions)}</td>
                    <td className="py-2.5 pr-4 text-slate-400">{month.basis_label}</td>
                    <td className="py-2.5 pr-4 text-right text-white">{formatDollars(month.deals)}</td>
                    <td className="py-2.5 text-right font-semibold text-white">{formatDollars(month.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {worksheet.notes && worksheet.notes.length > 0 ? (
        <section className={panelClassName} data-testid="tax-worksheet-notes">
          <h2 className="text-lg font-semibold text-white">What this worksheet does and does not include</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
            {worksheet.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {worksheet.sources && worksheet.sources.length > 0 ? (
        <section className={panelClassName} data-testid="tax-worksheet-sources">
          <h2 className="text-lg font-semibold text-white">Where the tax figures come from</h2>
          <ul className="mt-3 space-y-2 text-xs leading-5 text-slate-400">
            {worksheet.sources.map((source) => (
              <li key={source.key}>
                {source.says}{" "}
                <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-slate-300 underline underline-offset-2 hover:text-white">
                  Source
                </a>
                , checked {source.checked}.
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Display only: the month table's figures are the backend's numbers, shown as dollars and cents. */
function formatDollars(value: number): string {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
