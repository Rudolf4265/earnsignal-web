/** Shown when the API answers 409 REPORT_WITHHELD for a stored report. */
export const REPORT_WITHHELD_TITLE = "This report is blocked";
export const REPORT_WITHHELD_MESSAGE =
  "We blocked this report because it may include benchmark figures we no longer use. Nothing was deleted. If you have questions, contact admin@earnsigma.com.";

export function isReportWithheldError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as { status?: unknown; code?: unknown };
  return candidate.status === 409 && candidate.code === "REPORT_WITHHELD";
}
