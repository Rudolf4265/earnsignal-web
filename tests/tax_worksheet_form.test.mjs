import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// What the creator types for the tax worksheet, and what is sent.
// The worksheet itself is the backend's; the fixture is its own response.
const taxUrl = pathToFileURL(path.resolve("src/lib/api/tax.ts")).href;

test("a percentage typed by the creator is sent as a fraction, never as the bare number", async () => {
  const { bodyFromForm, EMPTY_TAX_WORKSHEET_FORM } = await import(taxUrl);

  const result = bodyFromForm({
    ...EMPTY_TAX_WORKSHEET_FORM,
    expensesForm: "share",
    expensesPercent: "15",
    incomeTaxPercent: "12.5%",
    otherIncomeToDate: "$2,400",
    fillUnknownMonths: true,
  });
  assert.deepEqual(result, {
    ok: true,
    body: {
      us_taxpayer: true,
      expenses_amount: null,
      expenses_share: "0.15",
      income_tax_rate: "0.125",
      year_to_date_income: null,
      other_income_to_date: "2400",
      fill_unknown_months: true,
    },
  });
});

test("nothing typed sends nothing: no rate and no expenses are ever filled in", async () => {
  const { bodyFromForm, EMPTY_TAX_WORKSHEET_FORM } = await import(taxUrl);
  assert.deepEqual(bodyFromForm({ ...EMPTY_TAX_WORKSHEET_FORM }), {
    ok: true,
    body: {
      us_taxpayer: true,
      expenses_amount: null,
      expenses_share: null,
      income_tax_rate: null,
      year_to_date_income: null,
      other_income_to_date: null,
      fill_unknown_months: false,
    },
  });
});

test("only the chosen form of expenses is sent", async () => {
  const { bodyFromForm, EMPTY_TAX_WORKSHEET_FORM } = await import(taxUrl);
  const typedBoth = { ...EMPTY_TAX_WORKSHEET_FORM, expensesAmount: "3000", expensesPercent: "20" };

  assert.deepEqual(
    [bodyFromForm({ ...typedBoth, expensesForm: "amount" }).body.expenses_amount, bodyFromForm({ ...typedBoth, expensesForm: "amount" }).body.expenses_share],
    ["3000", null],
  );
  assert.deepEqual(
    [bodyFromForm({ ...typedBoth, expensesForm: "share" }).body.expenses_amount, bodyFromForm({ ...typedBoth, expensesForm: "share" }).body.expenses_share],
    [null, "0.2"],
  );
  assert.deepEqual(
    [bodyFromForm({ ...typedBoth, expensesForm: "none" }).body.expenses_amount, bodyFromForm({ ...typedBoth, expensesForm: "none" }).body.expenses_share],
    [null, null],
  );
});

test("figures that make no sense are stopped on the page with a reason", async () => {
  const { bodyFromForm, EMPTY_TAX_WORKSHEET_FORM } = await import(taxUrl);

  assert.deepEqual(bodyFromForm({ ...EMPTY_TAX_WORKSHEET_FORM, incomeTaxPercent: "100" }), {
    ok: false,
    errors: { incomeTaxPercent: "Enter a percentage from 0 to under 100." },
  });
  assert.deepEqual(bodyFromForm({ ...EMPTY_TAX_WORKSHEET_FORM, expensesForm: "share", expensesPercent: "150", yearToDateIncome: "lots" }), {
    ok: false,
    errors: { expensesPercent: "Enter a percentage from 0 to 100.", yearToDateIncome: "Enter a dollar amount, like 1200." },
  });
  assert.equal(bodyFromForm({ ...EMPTY_TAX_WORKSHEET_FORM, incomeTaxPercent: "-5" }).ok, false);
});

test("saved figures come back into the form as the creator typed them", async () => {
  const { formFromInputs, shareToPercentText, EMPTY_TAX_WORKSHEET_FORM } = await import(taxUrl);
  const ready = JSON.parse(await readFile(path.resolve("tests/e2e/fixtures/tax_worksheet/ready.json"), "utf8")).worksheet;

  assert.deepEqual(formFromInputs(ready.inputs), {
    expensesForm: "share",
    expensesAmount: "",
    expensesPercent: "15",
    incomeTaxPercent: "12",
    yearToDateIncome: "",
    otherIncomeToDate: "",
    fillUnknownMonths: false,
  });
  assert.deepEqual(formFromInputs(null), EMPTY_TAX_WORKSHEET_FORM);
  assert.deepEqual([shareToPercentText(0.125), shareToPercentText(0.1087), shareToPercentText(null)], ["12.5", "10.87", ""]);
});
