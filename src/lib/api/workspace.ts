import { apiFetchJson } from "./client";
import type { UploadPlatform } from "./upload";

export type WorkspaceDataSourceState = "missing" | "processing" | "ready" | "failed";
export type WorkspaceDataSourceActionLabel = "Upload" | "Replace" | "Retry" | "View status";

type NullableString = string | null | undefined;

type RawWorkspaceDataSource = {
  platform?: UploadPlatform;
  label?: NullableString;
  descriptor?: NullableString;
  accepted_file_types_label?: NullableString;
  acceptedFileTypesLabel?: NullableString;
  report_role?: NullableString;
  reportRole?: NullableString;
  standalone_report_eligible?: boolean | null;
  standaloneReportEligible?: boolean | null;
  business_metrics_capable?: boolean | null;
  businessMetricsCapable?: boolean | null;
  role_summary?: NullableString;
  roleSummary?: NullableString;
  state?: WorkspaceDataSourceState | string;
  included_in_next_report?: boolean | null;
  includedInNextReport?: boolean | null;
  last_upload_at?: NullableString;
  lastUploadAt?: NullableString;
  last_ready_at?: NullableString;
  lastReadyAt?: NullableString;
  status_message?: NullableString;
  statusMessage?: NullableString;
  action_label?: WorkspaceDataSourceActionLabel | string;
  actionLabel?: WorkspaceDataSourceActionLabel | string;
};

type RawWorkspaceDataSourcesResponse = {
  workspace_id?: NullableString;
  workspaceId?: NullableString;
  supported_source_count?: number | null;
  supportedSourceCount?: number | null;
  ready_source_count?: number | null;
  readySourceCount?: number | null;
  processing_source_count?: number | null;
  processingSourceCount?: number | null;
  missing_source_count?: number | null;
  missingSourceCount?: number | null;
  failed_source_count?: number | null;
  failedSourceCount?: number | null;
  included_source_count?: number | null;
  includedSourceCount?: number | null;
  run_report_enabled?: boolean | null;
  runReportEnabled?: boolean | null;
  report_driving_ready_source_count?: number | null;
  reportDrivingReadySourceCount?: number | null;
  report_driving_included_source_count?: number | null;
  reportDrivingIncludedSourceCount?: number | null;
  eligible_for_report?: boolean | null;
  eligibleForReport?: boolean | null;
  blocking_reason?: NullableString;
  blockingReason?: NullableString;
  report_has_business_metrics?: boolean | null;
  reportHasBusinessMetrics?: boolean | null;
  report_readiness_note?: NullableString;
  reportReadinessNote?: NullableString;
  coverage_start?: NullableString;
  coverageStart?: NullableString;
  coverage_end?: NullableString;
  coverageEnd?: NullableString;
  months_present?: string[] | null;
  monthsPresent?: string[] | null;
  sources?: RawWorkspaceDataSource[] | null;
  additional_income?: RawAdditionalIncomeSource | null;
  additionalIncome?: RawAdditionalIncomeSource | null;
};

type RawAdditionalIncomeSource = {
  state?: NullableString;
  included_in_next_report?: boolean | null;
  upload_id?: NullableString;
  filename?: NullableString;
  updated_at?: NullableString;
};

export type WorkspaceSourceReportRole = "report_driving" | "supporting";

export type WorkspaceDataSource = {
  platform: UploadPlatform;
  label: string;
  descriptor: string;
  acceptedFileTypesLabel: string;
  reportRole: WorkspaceSourceReportRole;
  standaloneReportEligible: boolean;
  businessMetricsCapable: boolean;
  roleSummary: string;
  state: WorkspaceDataSourceState;
  includedInNextReport: boolean;
  lastUploadAt: string | null;
  lastReadyAt: string | null;
  statusMessage: string | null;
  actionLabel: WorkspaceDataSourceActionLabel;
};

export type WorkspaceDataSourcesResponse = {
  workspaceId: string | null;
  supportedSourceCount: number;
  readySourceCount: number;
  processingSourceCount: number;
  missingSourceCount: number;
  failedSourceCount: number;
  includedSourceCount: number;
  runReportEnabled: boolean;
  eligibleForReport: boolean;
  blockingReason: string | null;
  reportHasBusinessMetrics: boolean;
  reportReadinessNote: string | null;
  coverageStart: string | null;
  coverageEnd: string | null;
  monthsPresent: string[];
  reportDrivingReadySourceCount: number | null;
  reportDrivingIncludedSourceCount: number | null;
  sources: WorkspaceDataSource[];
  /** The creator's deals file (brand deals and other income). Not a platform source; null when none is uploaded. */
  additionalIncome: WorkspaceAdditionalIncomeSource | null;
};

export type WorkspaceAdditionalIncomeSource = {
  state: WorkspaceDataSourceState;
  includedInNextReport: boolean;
  uploadId: string | null;
  filename: string | null;
  updatedAt: string | null;
};

const WORKSPACE_DATA_SOURCE_STATES = new Set<WorkspaceDataSourceState>(["missing", "processing", "ready", "failed"]);
const WORKSPACE_ACTION_LABELS = new Set<WorkspaceDataSourceActionLabel>(["Upload", "Replace", "Retry", "View status"]);

function normalizeNullableString(value: NullableString): string | null {
  return typeof value === "string" ? value : null;
}

function normalizeCount(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function normalizeOptionalCount(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : null;
}

function hasOwnField(record: object | null | undefined, key: string): boolean {
  return Boolean(record) && Object.prototype.hasOwnProperty.call(record, key);
}

function normalizeEligibleForReport(raw: RawWorkspaceDataSourcesResponse | null | undefined): boolean {
  // Keep canonical eligibility authoritative when present, but avoid treating an omitted field as a hard false.
  const hasCanonicalEligibilityField = hasOwnField(raw, "eligible_for_report") || hasOwnField(raw, "eligibleForReport");
  if (hasCanonicalEligibilityField) {
    return raw?.eligible_for_report === true || raw?.eligibleForReport === true;
  }

  return raw?.run_report_enabled === true || raw?.runReportEnabled === true;
}

function normalizeWorkspaceDataSourceState(value: string | null | undefined): WorkspaceDataSourceState {
  return value && WORKSPACE_DATA_SOURCE_STATES.has(value as WorkspaceDataSourceState) ? (value as WorkspaceDataSourceState) : "missing";
}

function normalizeWorkspaceActionLabel(value: string | null | undefined): WorkspaceDataSourceActionLabel {
  return value && WORKSPACE_ACTION_LABELS.has(value as WorkspaceDataSourceActionLabel) ? (value as WorkspaceDataSourceActionLabel) : "Upload";
}

function normalizeWorkspaceSourceRole(value: string | null | undefined): WorkspaceSourceReportRole {
  return value === "report_driving" ? "report_driving" : "supporting";
}

function normalizeMonthsPresent(value: string[] | null | undefined): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((month): month is string => typeof month === "string" && month.trim().length > 0);
}

function normalizeWorkspaceDataSource(raw: RawWorkspaceDataSource): WorkspaceDataSource | null {
  const platform = raw.platform;
  if (!platform) {
    return null;
  }

  return {
    platform,
    label: normalizeNullableString(raw.label) ?? platform,
    descriptor: normalizeNullableString(raw.descriptor) ?? "",
    acceptedFileTypesLabel:
      normalizeNullableString(raw.accepted_file_types_label) ??
      normalizeNullableString(raw.acceptedFileTypesLabel) ??
      "",
    reportRole: normalizeWorkspaceSourceRole(
      normalizeNullableString(raw.report_role) ?? normalizeNullableString(raw.reportRole),
    ),
    standaloneReportEligible:
      raw.standalone_report_eligible === true || raw.standaloneReportEligible === true,
    businessMetricsCapable:
      raw.business_metrics_capable === true || raw.businessMetricsCapable === true,
    roleSummary:
      normalizeNullableString(raw.role_summary) ??
      normalizeNullableString(raw.roleSummary) ??
      "",
    state: normalizeWorkspaceDataSourceState(normalizeNullableString(raw.state)),
    includedInNextReport: raw.included_in_next_report === true || raw.includedInNextReport === true,
    lastUploadAt: normalizeNullableString(raw.last_upload_at) ?? normalizeNullableString(raw.lastUploadAt),
    lastReadyAt: normalizeNullableString(raw.last_ready_at) ?? normalizeNullableString(raw.lastReadyAt),
    statusMessage: normalizeNullableString(raw.status_message) ?? normalizeNullableString(raw.statusMessage),
    actionLabel: normalizeWorkspaceActionLabel(
      normalizeNullableString(raw.action_label) ?? normalizeNullableString(raw.actionLabel),
    ),
  };
}

function normalizeAdditionalIncomeSource(
  raw: RawAdditionalIncomeSource | null | undefined,
): WorkspaceAdditionalIncomeSource | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const state = normalizeNullableString(raw.state) as WorkspaceDataSourceState | null;
  if (!state || !WORKSPACE_DATA_SOURCE_STATES.has(state) || state === "missing") {
    return null;
  }
  return {
    state,
    includedInNextReport: raw.included_in_next_report === true,
    uploadId: normalizeNullableString(raw.upload_id),
    filename: normalizeNullableString(raw.filename),
    updatedAt: normalizeNullableString(raw.updated_at),
  };
}

export function normalizeWorkspaceDataSourcesResponse(
  raw: RawWorkspaceDataSourcesResponse | null | undefined,
): WorkspaceDataSourcesResponse {
  const sources = Array.isArray(raw?.sources) ? raw.sources.map(normalizeWorkspaceDataSource).filter((source): source is WorkspaceDataSource => source !== null) : [];

  return {
    workspaceId: normalizeNullableString(raw?.workspace_id) ?? normalizeNullableString(raw?.workspaceId),
    supportedSourceCount: normalizeCount(raw?.supported_source_count ?? raw?.supportedSourceCount),
    readySourceCount: normalizeCount(raw?.ready_source_count ?? raw?.readySourceCount),
    processingSourceCount: normalizeCount(raw?.processing_source_count ?? raw?.processingSourceCount),
    missingSourceCount: normalizeCount(raw?.missing_source_count ?? raw?.missingSourceCount),
    failedSourceCount: normalizeCount(raw?.failed_source_count ?? raw?.failedSourceCount),
    includedSourceCount: normalizeCount(raw?.included_source_count ?? raw?.includedSourceCount),
    runReportEnabled: raw?.run_report_enabled === true || raw?.runReportEnabled === true,
    eligibleForReport: normalizeEligibleForReport(raw),
    blockingReason: normalizeNullableString(raw?.blocking_reason) ?? normalizeNullableString(raw?.blockingReason),
    reportHasBusinessMetrics:
      raw?.report_has_business_metrics === true || raw?.reportHasBusinessMetrics === true,
    reportReadinessNote:
      normalizeNullableString(raw?.report_readiness_note) ?? normalizeNullableString(raw?.reportReadinessNote),
    coverageStart: normalizeNullableString(raw?.coverage_start) ?? normalizeNullableString(raw?.coverageStart),
    coverageEnd: normalizeNullableString(raw?.coverage_end) ?? normalizeNullableString(raw?.coverageEnd),
    monthsPresent: normalizeMonthsPresent(raw?.months_present ?? raw?.monthsPresent),
    reportDrivingReadySourceCount: normalizeOptionalCount(
      raw?.report_driving_ready_source_count ?? raw?.reportDrivingReadySourceCount,
    ),
    reportDrivingIncludedSourceCount: normalizeOptionalCount(
      raw?.report_driving_included_source_count ?? raw?.reportDrivingIncludedSourceCount,
    ),
    sources,
    additionalIncome: normalizeAdditionalIncomeSource(raw?.additional_income ?? raw?.additionalIncome),
  };
}

export async function fetchWorkspaceDataSources(): Promise<WorkspaceDataSourcesResponse> {
  const data = await apiFetchJson<RawWorkspaceDataSourcesResponse>("workspace.dataSources", "/v1/workspace/data-sources", {
    method: "GET",
  });

  return normalizeWorkspaceDataSourcesResponse(data);
}

/**
 * Explicitly include or exclude a saved workspace source from future report runs.
 * Setting selected=false excludes the source without deleting it.
 * Returns the updated workspace data sources so the UI can refresh in one round-trip.
 */
export async function updateSourceSelection(platform: string, selected: boolean): Promise<WorkspaceDataSourcesResponse> {
  const data = await apiFetchJson<RawWorkspaceDataSourcesResponse>(
    "workspace.updateSourceSelection",
    `/v1/workspace/sources/${encodeURIComponent(platform)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ selected }),
    },
  );
  return normalizeWorkspaceDataSourcesResponse(data);
}

export type ClearWorkspaceDataResult = {
  cleared: boolean;
  sourcesCleared: number;
  message: string;
};

/**
 * Permanently clear all saved source data for this workspace.
 * Report history and account/billing state are NOT affected.
 */
export async function clearWorkspaceData(): Promise<ClearWorkspaceDataResult> {
  const data = await apiFetchJson<Record<string, unknown>>("workspace.clearData", "/v1/workspace/clear-data", {
    method: "POST",
  });
  return {
    cleared: data.cleared === true,
    sourcesCleared: typeof data.sources_cleared === "number" ? data.sources_cleared : 0,
    message: typeof data.message === "string" ? data.message : "",
  };
}

/**
 * Remove a single staged source from this creator's workspace.
 * Deletes the staged source row so it no longer appears in workspace or
 * counts towards report eligibility. Returns the updated workspace state.
 */
export async function removeWorkspaceSource(platform: UploadPlatform): Promise<WorkspaceDataSourcesResponse> {
  const data = await apiFetchJson<RawWorkspaceDataSourcesResponse>(
    "workspace.removeSource",
    `/v1/workspace/sources/${encodeURIComponent(platform)}`,
    {
      method: "DELETE",
    },
  );
  return normalizeWorkspaceDataSourcesResponse(data);
}
