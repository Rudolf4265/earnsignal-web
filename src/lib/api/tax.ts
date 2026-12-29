import { apiFetchBlob, apiFetchJson } from "./client";

/**
 * The tax worksheet a creator takes to their accountant.
 *
 * Every figure and every sentence is the backend's
 * (creator_optimizer reporting/tax_worksheet.py). This file reads it and sends
 * back what the creator typed. It works nothing out about tax.
 */

export type TaxWorksheetStatus = "ready" | "not_set_up" | "no_report" | "unavailable";

export type TaxWorksheetRow = {
  key: string;
  label: string;
  value: string;
  amount: number | null;
  note: string | null;
};

export type TaxWorksheetCheck = {
  share: number;
  label: string;
  amount_label: string;
  left_for_income_tax_label: string;
  income_tax_rate_covered_label: string;
  covers_chosen_rate: boolean | null;
  verdict: string | null;
};

export type TaxWorksheetMonth = {
  month: string;
  label: string;
  subscriptions: number;
  basis: string;
  basis_label: string;
  deals: number;
  total: number;
};

export type TaxWorksheetInputs = {
  us_taxpayer: boolean;
  expenses_amount: number | null;
  expenses_share: number | null;
  income_tax_rate: number | null;
  year_to_date_income: number | null;
  other_income_to_date: number | null;
  fill_unknown_months: boolean;
};

export type TaxWorksheetNextPayment = {
  tax_year: number;
  number: number;
  due: string;
  due_label: string;
  days_until: number;
  period_label: string;
  date_is_published: boolean;
  note: string | null;
  period_note: string | null;
};

export type TaxWorksheet = {
  version: string;
  title: string;
  label: string;
  status: TaxWorksheetStatus;
  country: string;
  tax_year: number | null;
  as_of: string;
  as_of_label: string;
  disclaimer: string;
  reviewed_by_tax_professional: boolean;
  message?: string;
  report?: { report_id: string | null; month: string; month_label: string };
  headline?: { label: string; value: string; amount: number; detail: string };
  inputs?: TaxWorksheetInputs;
  income?: { months: TaxWorksheetMonth[]; months_replaced_by_typed_total: boolean };
  groups?: Array<{ heading: string; rows: TaxWorksheetRow[] }>;
  rule_of_thumb?: { heading: string; intro: string; checks: TaxWorksheetCheck[] };
  next_payment?: TaxWorksheetNextPayment | null;
  notes?: string[];
  sources?: Array<{ key: string; url: string; checked: string; says: string }>;
};

type WorksheetEnvelope = { worksheet: TaxWorksheet };

function withReport(path: string, reportId: string | null | undefined): string {
  return reportId ? `${path}?report_id=${encodeURIComponent(reportId)}` : path;
}

export async function fetchTaxWorksheet(reportId?: string | null): Promise<TaxWorksheet> {
  const data = await apiFetchJson<WorksheetEnvelope>("tax.worksheet", withReport("/v1/tax/worksheet", reportId));
  return data.worksheet;
}

/** What the page sends. Rates and shares are fractions as strings ("0.12"), amounts are dollars ("1200"). */
export type TaxWorksheetInputsBody = {
  us_taxpayer: true;
  expenses_amount: string | null;
  expenses_share: string | null;
  income_tax_rate: string | null;
  year_to_date_income: string | null;
  other_income_to_date: string | null;
  fill_unknown_months: boolean;
};

export async function saveTaxWorksheetInputs(body: TaxWorksheetInputsBody, reportId?: string | null): Promise<TaxWorksheet> {
  const data = await apiFetchJson<WorksheetEnvelope>("tax.saveInputs", withReport("/v1/tax/worksheet/inputs", reportId), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return data.worksheet;
}

export async function deleteTaxWorksheetInputs(): Promise<void> {
  await apiFetchJson<{ deleted: boolean }>("tax.deleteInputs", "/v1/tax/worksheet/inputs", { method: "DELETE" });
}

export async function fetchTaxWorksheetPdf(reportId?: string | null): Promise<Blob> {
  return apiFetchBlob("tax.worksheetPdf", withReport("/v1/tax/worksheet.pdf", reportId));
}

// ── What the creator types ───────────────────────────────────────────────────

export type ExpensesForm = "none" | "amount" | "share";

/** The form as the creator sees it: percentages as they would say them ("12" for 12%), dollars as typed. */
export type TaxWorksheetForm = {
  expensesForm: ExpensesForm;
  expensesAmount: string;
  expensesPercent: string;
  incomeTaxPercent: string;
  yearToDateIncome: string;
  otherIncomeToDate: string;
  fillUnknownMonths: boolean;
};

export const EMPTY_TAX_WORKSHEET_FORM: TaxWorksheetForm = {
  expensesForm: "none",
  expensesAmount: "",
  expensesPercent: "",
  incomeTaxPercent: "",
  yearToDateIncome: "",
  otherIncomeToDate: "",
  fillUnknownMonths: false,
};

function trimNumber(value: number, places: number): string {
  return value.toFixed(places).replace(/\.?0+$/, "");
}

/** 0.125 -> "12.5". Null and nonsense -> "". */
export function shareToPercentText(share: number | null | undefined): string {
  return typeof share === "number" && Number.isFinite(share) ? trimNumber(share * 100, 2) : "";
}

function amountText(amount: number | null | undefined): string {
  return typeof amount === "number" && Number.isFinite(amount) ? trimNumber(amount, 2) : "";
}

export function formFromInputs(inputs: TaxWorksheetInputs | null | undefined): TaxWorksheetForm {
  if (!inputs) {
    return { ...EMPTY_TAX_WORKSHEET_FORM };
  }
  return {
    expensesForm: inputs.expenses_amount != null ? "amount" : inputs.expenses_share != null ? "share" : "none",
    expensesAmount: amountText(inputs.expenses_amount),
    expensesPercent: shareToPercentText(inputs.expenses_share),
    incomeTaxPercent: shareToPercentText(inputs.income_tax_rate),
    yearToDateIncome: amountText(inputs.year_to_date_income),
    otherIncomeToDate: amountText(inputs.other_income_to_date),
    fillUnknownMonths: inputs.fill_unknown_months === true,
  };
}

function parseTyped(text: string): number | null | "invalid" {
  const cleaned = text.replace(/[$,%\s]/g, "");
  if (cleaned === "") {
    return null;
  }
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return "invalid";
  }
  return Number(cleaned);
}

export type TaxWorksheetFormResult =
  | { ok: true; body: TaxWorksheetInputsBody }
  | { ok: false; errors: Partial<Record<keyof TaxWorksheetForm, string>> };

/**
 * Turn what was typed into what the API takes. A percentage becomes a
 * fraction ("12" -> "0.12"); the backend refuses 12 as a rate because it would
 * mean 1,200%.
 */
export function bodyFromForm(form: TaxWorksheetForm): TaxWorksheetFormResult {
  const errors: Partial<Record<keyof TaxWorksheetForm, string>> = {};

  const dollars = (field: "expensesAmount" | "yearToDateIncome" | "otherIncomeToDate"): string | null => {
    const parsed = parseTyped(form[field]);
    if (parsed === "invalid") {
      errors[field] = "Enter a dollar amount, like 1200.";
      return null;
    }
    return parsed === null ? null : trimNumber(parsed, 2);
  };
  const percent = (field: "expensesPercent" | "incomeTaxPercent", max: number, inclusive: boolean): string | null => {
    const parsed = parseTyped(form[field]);
    if (parsed === "invalid" || (parsed !== null && (inclusive ? parsed > max : parsed >= max))) {
      errors[field] = inclusive ? `Enter a percentage from 0 to ${max}.` : `Enter a percentage from 0 to under ${max}.`;
      return null;
    }
    return parsed === null ? null : trimNumber(parsed / 100, 4);
  };

  const body: TaxWorksheetInputsBody = {
    us_taxpayer: true,
    expenses_amount: form.expensesForm === "amount" ? dollars("expensesAmount") : null,
    expenses_share: form.expensesForm === "share" ? percent("expensesPercent", 100, true) : null,
    income_tax_rate: percent("incomeTaxPercent", 100, false),
    year_to_date_income: dollars("yearToDateIncome"),
    other_income_to_date: dollars("otherIncomeToDate"),
    fill_unknown_months: form.fillUnknownMonths,
  };
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, body };
}
