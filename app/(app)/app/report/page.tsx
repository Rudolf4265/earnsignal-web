"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "../_components/dashboard/Badge";
import { EmptyState } from "../_components/dashboard/EmptyState";
import { Panel } from "../_components/dashboard/Panel";
import { SkeletonBlock } from "../../_components/ui/skeleton";
import { FeatureGuard } from "../../_components/feature-guard";
import { useEntitlementState } from "../../_components/use-entitlement-state";
import { ErrorBanner } from "@/src/components/ui/error-banner";
import { Button, buttonClassName } from "@/src/components/ui/button";
import { PageHeader } from "@/src/components/ui/page-header";
import { isApiError, isEntitlementRequiredError } from "@/src/lib/api/client";
import {
  downloadReportArtifactPdf,
  fetchReportsList,
  patchReportName,
  fetchReportRunStatus,
  getReportErrorMessage,
  type ReportListItem,
} from "@/src/lib/api/reports";
import {
  buildReportListExperienceModel,
  isInFlightReportStatus,
  overlayReportRunStatus,
  toReportListRows,
  type ReportListRow,
} from "@/src/lib/report/list-model";

type ReportsState = {
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  entitlementRequired: boolean;
  requestId?: string;
  items: ReportListItem[];
  nextOffset: number | null;
  hasMore: boolean;
};

const initialState: ReportsState = {
  loading: true,
  loadingMore: false,
  error: null,
  entitlementRequired: false,
  requestId: undefined,
  items: [],
  nextOffset: null,
  hasMore: false,
};

const REPORT_STATUS_POLL_INTERVAL_MS = 10_000;

async function hydrateActiveReportItems(items: ReportListItem[]): Promise<ReportListItem[]> {
  const activeItems = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => Boolean(item.reportId) && isInFlightReportStatus(item.status));

  if (activeItems.length === 0) {
    return items;
  }

  const nextItems = [...items];

  await Promise.all(
    activeItems.map(async ({ item, index }) => {
      try {
        const status = await fetchReportRunStatus(item.reportId as string);
        nextItems[index] = overlayReportRunStatus(item, status);
      } catch {
        // Keep the list response as-is when status hydration fails.
      }
    }),
  );

  return nextItems;
}

export default function ReportsPage() {
  const entitlementState = useEntitlementState();
  const [state, setState] = useState<ReportsState>(initialState);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadEntitlementRequired, setDownloadEntitlementRequired] = useState(false);
  const [downloadRequestId, setDownloadRequestId] = useState<string | undefined>(undefined);
  const [downloadingReportId, setDownloadingReportId] = useState<string | null>(null);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string>("");

  const reportRows = useMemo(() => toReportListRows(state.items), [state.items]);
  const reportListExperience = useMemo(
    () => buildReportListExperienceModel({ entitlements: entitlementState, reportCount: reportRows.length }),
    [entitlementState, reportRows.length],
  );
  const hasInFlightReports = useMemo(
    () => state.items.some((item) => item.reportId && isInFlightReportStatus(item.status)),
    [state.items],
  );

  useEffect(() => {
    let cancelled = false;

    async function loadInitialPage() {
      setState({
        loading: true,
        loadingMore: false,
        error: null,
        entitlementRequired: false,
        requestId: undefined,
        items: [],
        nextOffset: null,
        hasMore: false,
      });

      try {
        const page = await fetchReportsList();
        const hydratedItems = await hydrateActiveReportItems(page.items);

        if (cancelled) {
          return;
        }

        setState({
          loading: false,
          loadingMore: false,
          error: null,
          entitlementRequired: false,
          requestId: undefined,
          items: hydratedItems,
          nextOffset: page.nextOffset,
          hasMore: page.hasMore,
        });
      } catch (error) {
        if (cancelled) {
          return;
        }

        setState({
          loading: false,
          loadingMore: false,
          error: getReportErrorMessage(error),
          entitlementRequired: isEntitlementRequiredError(error),
          requestId: isApiError(error) ? error.requestId : undefined,
          items: [],
          nextOffset: null,
          hasMore: false,
        });
      }
    }

    void loadInitialPage();

    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  const retryLoad = useCallback(() => {
    setReloadNonce((prev) => prev + 1);
  }, []);

  const loadMore = useCallback(async () => {
    if (state.loading || state.loadingMore || !state.hasMore || state.nextOffset === null) {
      return;
    }

    setState((prev) => ({
      ...prev,
      loadingMore: true,
      error: null,
      entitlementRequired: false,
      requestId: undefined,
    }));

    try {
      const page = await fetchReportsList(state.nextOffset);
      const hydratedItems = await hydrateActiveReportItems(page.items);
      setState((prev) => ({
        ...prev,
        loadingMore: false,
        items: [...prev.items, ...hydratedItems],
        nextOffset: page.nextOffset,
        hasMore: page.hasMore,
      }));
    } catch (error) {
      setState((prev) => ({
        ...prev,
        loadingMore: false,
        error: getReportErrorMessage(error),
        entitlementRequired: isEntitlementRequiredError(error),
        requestId: isApiError(error) ? error.requestId : undefined,
      }));
    }
  }, [state.hasMore, state.loading, state.loadingMore, state.nextOffset]);

  const refreshInFlightReportStatuses = useCallback(async () => {
    if (state.loading || state.loadingMore || !hasInFlightReports) {
      return;
    }

    const capturedItems = state.items;
    const hydratedItems = await hydrateActiveReportItems(capturedItems);

    setState((prev) => {
      if (prev.items !== capturedItems) {
        return prev;
      }

      return {
        ...prev,
        items: hydratedItems,
      };
    });
  }, [hasInFlightReports, state.items, state.loading, state.loadingMore]);

  useEffect(() => {
    if (state.loading || state.loadingMore || !hasInFlightReports) {
      return;
    }

    const intervalHandle = window.setInterval(() => {
      void refreshInFlightReportStatuses();
    }, REPORT_STATUS_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalHandle);
    };
  }, [hasInFlightReports, refreshInFlightReportStatuses, state.loading, state.loadingMore]);

  const handleDownload = useCallback(
    async (row: ReportListRow) => {
      if (
        !row.canDownload ||
        (!entitlementState.canDownloadPdf && !entitlementState.isFounder) ||
        !row.reportId ||
        !row.artifactUrl ||
        downloadingReportId
      ) {
        return;
      }

      setDownloadError(null);
      setDownloadEntitlementRequired(false);
      setDownloadRequestId(undefined);
      setDownloadingReportId(row.reportId);

      try {
        await downloadReportArtifactPdf({
          reportId: row.reportId,
          title: row.title,
          artifactUrl: row.artifactUrl,
        });
      } catch (error) {
        setDownloadError(getReportErrorMessage(error));
        setDownloadEntitlementRequired(isEntitlementRequiredError(error));
        setDownloadRequestId(isApiError(error) ? error.requestId : undefined);
      } finally {
        setDownloadingReportId(null);
      }
    },
    [downloadingReportId, entitlementState.canDownloadPdf, entitlementState.isFounder],
  );


  const handleSaveName = useCallback(
    async (reportId: string) => {
      const trimmed = editingName.trim();
      // Optimistically update state
      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.reportId === reportId ? { ...item, runName: trimmed || null } : item,
        ),
      }));
      setEditingReportId(null);
      try {
        await patchReportName(reportId, trimmed || null);
      } catch {
        // On error just leave the optimistic value — non-critical
      }
    },
    [editingName],
  );

  return (
    <FeatureGuard feature="report">
      <div className="space-y-6">
        <PageHeader
          title="Reports"
          subtitle="Open purchased reports, review current runs, and access report data."
          actions={
            <Link href="/app/data" className={buttonClassName({ variant: "primary" })}>
              Upload
            </Link>
          }
        />

        {state.error ? (
          <ErrorBanner
            title="Report list unavailable"
            message={state.error}
            requestId={state.requestId}
            onRetry={retryLoad}
            action={
              state.entitlementRequired && !entitlementState.isFounder ? (
                <Link href="/app/billing" className={buttonClassName({ variant: "secondary", size: "sm" })}>
                  Go to Billing
                </Link>
              ) : undefined
            }
          />
        ) : null}
        {downloadError ? (
          <ErrorBanner
            title="Report download unavailable"
            message={downloadError}
            requestId={downloadRequestId}
            retryLabel="Dismiss"
            onRetry={() => {
              setDownloadError(null);
              setDownloadEntitlementRequired(false);
              setDownloadRequestId(undefined);
            }}
            action={
              downloadEntitlementRequired && !entitlementState.isFounder ? (
                <Link href="/app/billing" className={buttonClassName({ variant: "secondary", size: "sm" })}>
                  Go to Billing
                </Link>
              ) : undefined
            }
          />
        ) : null}

        <Panel title={reportListExperience.sectionTitle} description={reportListExperience.sectionDescription}>
          {state.loading ? (
            <div className="overflow-hidden rounded-2xl border border-brand-border" data-testid="report-list-loading">
              <div className="grid grid-cols-[minmax(14rem,1.7fr)_10rem_9rem_minmax(15rem,1fr)] bg-brand-panel-muted/80 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-brand-text-muted">
                <span>Report</span>
                <span>Analyzed window</span>
                <span>Status</span>
                <span className="text-right">Actions</span>
              </div>
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="grid grid-cols-[minmax(14rem,1.7fr)_10rem_9rem_minmax(15rem,1fr)] items-center border-t border-brand-border bg-brand-panel px-4 py-3">
                  <div className="space-y-2">
                    <SkeletonBlock className="h-4 w-40" />
                    <SkeletonBlock className="h-3 w-28" />
                  </div>
                  <SkeletonBlock className="h-4 w-24" />
                  <SkeletonBlock className="h-6 w-20 rounded-full" />
                  <div className="ml-auto flex gap-2">
                    <SkeletonBlock className="h-8 w-16" />
                    <SkeletonBlock className="h-8 w-24" />
                  </div>
                </div>
              ))}
            </div>
          ) : reportRows.length > 0 ? (
            <div className="space-y-3">
              {reportListExperience.continuityBody ? (
                <div
                  className="rounded-2xl border border-brand-accent-blue/35 bg-brand-panel-muted/60 px-4 py-3 text-sm text-brand-text-secondary"
                  data-testid="report-list-continuity-framing"
                >
                  {reportListExperience.continuityBody}
                </div>
              ) : null}

              <div
                className="overflow-hidden rounded-2xl border border-brand-border"
                data-testid="report-list"
                aria-label="Report list table"
              >
                <div className="grid grid-cols-[minmax(14rem,1.7fr)_10rem_9rem_minmax(15rem,1fr)] bg-brand-panel-muted/80 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-brand-text-muted">
                  <span>Report</span>
                  <span>Analyzed window</span>
                  <span>Status</span>
                  <span className="text-right">Actions</span>
                </div>

                {reportRows.map((row) => {
                  const canOfferPdfDownload = row.canDownload && (entitlementState.canDownloadPdf || entitlementState.isFounder);
                  const downloadTooltip = row.canDownload ? "Report or Pro access is required to download this PDF" : "PDF not available yet";

                  return (
                    <div
                      key={row.id}
                      className="grid grid-cols-[minmax(14rem,1.7fr)_10rem_9rem_minmax(15rem,1fr)] items-center border-t border-brand-border bg-brand-panel px-4 py-3 transition hover:bg-brand-panel-muted/70"
                    >
                      <div className="group min-w-[12rem] pr-4">
                        {row.reportId && editingReportId === row.reportId ? (
                          <input
                            autoFocus
                            type="text"
                            value={editingName}
                            maxLength={255}
                            placeholder={row.title}
                            className="w-full rounded border border-brand-accent-blue bg-brand-bg-elevated px-2 py-1 text-sm font-semibold text-brand-text-primary outline-none focus:ring-1 focus:ring-brand-accent-blue"
                            onChange={(e) => setEditingName(e.target.value)}
                            onBlur={() => { void handleSaveName(row.reportId!); }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") { void handleSaveName(row.reportId!); }
                              if (e.key === "Escape") { setEditingReportId(null); }
                            }}
                          />
                        ) : (
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-brand-text-primary">{row.title}</p>
                            {row.reportId ? (
                              <button
                                type="button"
                                title="Rename report"
                                className="opacity-0 group-hover:opacity-100 transition-opacity text-brand-text-muted hover:text-brand-text-primary"
                                onClick={() => { setEditingReportId(row.reportId); setEditingName(row.runName ?? ""); }}
                              >
                                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <path d="M11.586 1.586a2 2 0 1 1 2.828 2.828L5.414 13.414 2 14l.586-3.414L11.586 1.586Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                </svg>
                              </button>
                            ) : null}
                          </div>
                        )}
                        {reportListExperience.showSourceSummary && (row.sourceCountLabel || row.platformSummary) ? (
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-brand-text-muted" data-testid="report-list-source-summary">
                            {row.sourceCountLabel ? <span>{row.sourceCountLabel}</span> : null}
                            {row.platformSummary ? <span>{row.platformSummary}</span> : null}
                          </div>
                        ) : null}
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-brand-text-muted">
                          <span>{`Created ${row.createdAtLabel}`}</span>
                        </div>
                      </div>

                      <div className="pr-4">
                        <p className="text-xs text-brand-text-muted">{row.analysisWindowLabel ?? "Latest available"}</p>
                      </div>

                      <div>
                        <Badge variant={row.statusVariant}>{row.statusLabel}</Badge>
                      </div>

                      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                        {row.canView && row.viewHref ? (
                          <Link href={row.viewHref} className={buttonClassName({ variant: "primary", size: "sm" })}>
                            {reportListExperience.primaryActionLabel}
                          </Link>
                        ) : (
                          <span className="inline-flex rounded-full border border-amber-300/35 bg-amber-300/15 px-3 py-1.5 text-xs font-medium text-amber-100">
                            Unavailable
                          </span>
                        )}

                        {canOfferPdfDownload ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleDownload(row)}
                            disabled={Boolean(downloadingReportId)}
                          >
                            {downloadingReportId === row.reportId ? "Downloading..." : "Download PDF"}
                          </Button>
                        ) : (
                          <div className="group relative">
                            <button
                              type="button"
                              disabled
                              className={buttonClassName({
                                variant: "secondary",
                                size: "sm",
                                className: "border-brand-border text-brand-text-muted",
                              })}
                              aria-describedby={`report-tooltip-${row.id}`}
                            >
                              Download PDF
                            </button>
                            <div
                              id={`report-tooltip-${row.id}`}
                              role="tooltip"
                              className="pointer-events-none absolute left-1/2 top-[calc(100%+8px)] z-10 w-max -translate-x-1/2 rounded-md border border-brand-border bg-brand-bg-elevated px-2 py-1 text-[11px] text-brand-text-secondary opacity-0 shadow-brand-card transition group-hover:opacity-100 group-focus-within:opacity-100"
                            >
                              {downloadTooltip}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {state.hasMore ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-brand-text-muted">
                    {reportListExperience.kind === "report_history"
                      ? "Showing the most recent page of report history."
                      : reportListExperience.kind === "purchased_reports"
                        ? "Showing the most recent page of purchased reports."
                        : "Showing the most recent page of reports."}
                  </p>
                  <Button type="button" variant="secondary" size="sm" onClick={() => void loadMore()} disabled={state.loadingMore}>
                    {state.loadingMore ? "Loading..." : "Load more"}
                  </Button>
                </div>
              ) : null}

              {reportListExperience.upgradePrompt ? (
                <div className="rounded-2xl border border-brand-border bg-brand-panel-muted/60 px-4 py-3 text-sm text-brand-text-secondary">
                  <p>{reportListExperience.upgradePrompt}</p>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState title="No reports yet" body="Upload data to generate your first report." ctaLabel="Upload" ctaHref="/app/data" />
          )}
        </Panel>
      </div>
    </FeatureGuard>
  );
}
