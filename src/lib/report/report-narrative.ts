/**
 * The written report, as the backend wrote it.
 *
 * Until 2026-12 this page composed its own headline, findings, opportunities
 * and action plan from templates and string matching, and showed one of the
 * backend's three summary paragraphs. A customer read "Revenue trend is down"
 * and "Tier-level detail was not included in this export" on a report where
 * neither was true (production report 25ac67ef).
 *
 * The backend now sends `report_narrative` (the whole written report),
 * `business_health` (the score and its components) and `risk_labels` (one
 * label per risk). This module reads them. It formats; it writes no sentences
 * about the creator's business.
 */

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function texts(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter((item): item is string => item !== null) : [];
}

function records(value: unknown): UnknownRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/** The report body, whether the artifact wraps it in `report` or not. */
export function readReportRoot(artifact: unknown): UnknownRecord | null {
  if (isRecord(artifact) && isRecord(artifact.report)) {
    return artifact.report;
  }
  return isRecord(artifact) ? artifact : null;
}

const PLATFORM_NAMES: Record<string, string> = {
  patreon: "Patreon",
  substack: "Substack",
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
};

export function platformDisplayName(platform: unknown): string {
  const key = String(platform ?? "").trim().toLowerCase();
  if (!key) {
    return "";
  }
  return PLATFORM_NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

function currency(value: number): string {
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

export type NarrativeFinding = { id: string; title: string; detail: string };
export type NarrativeOpportunity = { id: string; title: string; detail: string; estimatedValue: string | null; timeframe: string | null };
export type NarrativeAction = { id: string; title: string; detail: string; timeframe: string | null };

export type ReportNarrative = {
  version: string | null;
  /** "live": written by the model and passed every check. "fallback": built from the same facts without it. */
  status: "live" | "fallback";
  headline: string;
  summary: string[];
  keyPoints: string[];
  findings: NarrativeFinding[];
  strengths: string[];
  risks: string[];
  opportunities: NarrativeOpportunity[];
  actions: NarrativeAction[];
};

/**
 * The narrative, or null when the report predates it or it is unusable.
 * Null means the page keeps rendering the report the way it did before.
 */
export function readReportNarrative(artifact: unknown): ReportNarrative | null {
  const root = readReportRoot(artifact);
  const raw = root && isRecord(root.report_narrative) ? root.report_narrative : null;
  if (!raw) {
    return null;
  }

  const headline = text(raw.headline);
  const summary = texts(raw.summary);
  if (!headline || summary.length === 0) {
    return null;
  }

  const findings = records(raw.findings)
    .map((item, index) => {
      const title = text(item.title);
      return title ? { id: `finding-${index + 1}`, title, detail: text(item.detail) ?? "" } : null;
    })
    .filter((item): item is NarrativeFinding => item !== null);
  const opportunities = records(raw.opportunities)
    .map((item, index) => {
      const title = text(item.title);
      return title
        ? {
            id: `opportunity-${index + 1}`,
            title,
            detail: text(item.detail) ?? "",
            estimatedValue: text(item.estimated_value),
            timeframe: text(item.timeframe),
          }
        : null;
    })
    .filter((item): item is NarrativeOpportunity => item !== null);
  const actions = records(raw.actions)
    .map((item, index) => {
      const title = text(item.title);
      return title ? { id: `action-${index + 1}`, title, detail: text(item.detail) ?? "", timeframe: text(item.timeframe) } : null;
    })
    .filter((item): item is NarrativeAction => item !== null);

  return {
    version: text(raw.version),
    status: raw.status === "live" ? "live" : "fallback",
    headline,
    summary,
    keyPoints: texts(raw.key_points),
    findings,
    strengths: texts(raw.strengths),
    risks: texts(raw.risks),
    opportunities,
    actions,
  };
}

export type BusinessHealthComponent = { key: string; label: string; scoreLabel: string; valueLabel: string };

export type BusinessHealth = {
  version: string | null;
  score: number;
  scoreLabel: string;
  /**
   * True when retention, the heaviest part, is not measured. The score then
   * covers the other parts only: it is always labelled partial and has no
   * "Strong" or "Solid" verdict.
   */
  partial: boolean;
  /** "Business Health", or "Business Health (partial)". Use it wherever the score is shown. */
  title: string;
  bandLabel: string | null;
  confidence: string | null;
  measured: BusinessHealthComponent[];
  /** Named, never scored. */
  notMeasured: string[];
  /**
   * Why each unmeasured part is unmeasured, in the backend's words. The page
   * used to add "These need more than one month of data" itself, which is
   * wrong for tiers and churn and was still shown on a creator's second report.
   */
  notMeasuredNote: string | null;
};

const BAND_LABELS: Record<string, string> = { strong: "Strong", solid: "Solid", mixed: "Mixed", at_risk: "At risk" };

export function readBusinessHealth(artifact: unknown): BusinessHealth | null {
  const root = readReportRoot(artifact);
  const raw = root && isRecord(root.business_health) ? root.business_health : null;
  const score = raw ? finite(raw.score) : null;
  if (!raw || score === null) {
    return null;
  }

  const partial = raw.partial === true;
  const components = records(raw.components);
  const notMeasured = components
    .filter((component) => component.measured !== true)
    .map((component) => text(component.label))
    .filter((label): label is string => label !== null);
  return {
    version: text(raw.version),
    score,
    scoreLabel: `${Math.round(score)}/100`,
    partial,
    title: partial ? "Business Health (partial)" : "Business Health",
    bandLabel: partial ? "Partial score" : (BAND_LABELS[String(raw.band ?? "")] ?? null),
    confidence: text(raw.confidence),
    measured: components
      .filter((component) => component.measured === true && finite(component.score) !== null && text(component.label))
      .map((component) => ({
        key: String(component.key ?? component.label),
        label: text(component.label) as string,
        scoreLabel: `${Math.round(finite(component.score) as number)}/100`,
        valueLabel: text(component.value_label) ?? "",
      })),
    notMeasured,
    notMeasuredNote:
      [
        partial ? text(raw.partial_note) : null,
        text(raw.not_measured_note) ??
          (notMeasured.length > 0 ? `Not measured, and not counted in the score: ${notMeasured.join(", ")}.` : null),
      ]
        .filter((note): note is string => note !== null)
        .join(" ") || null,
  };
}

/** Why there is no Business Health score, when the backend says there is none (e.g. no revenue in the upload). */
export function readBusinessHealthNotScoredReason(artifact: unknown): string | null {
  const root = readReportRoot(artifact);
  const raw = root && isRecord(root.business_health) ? root.business_health : null;
  return raw && finite(raw.score) === null ? text(raw.not_scored_reason) : null;
}

export type AdditionalIncomeRow = { label: string; value: string };

/**
 * Brand deals and other income from the creator's deals file. Shown beside
 * subscription income and never added to it: the backend counts paid and
 * delivered deals, averages them over six months, and lists booked deals apart.
 */
export type AdditionalIncome = {
  /** "Nov 2025 to Apr 2026" */
  windowLabel: string;
  /** False when the file has deals but none in the six-month window. */
  hasIncomeInWindow: boolean;
  monthlyAverageLabel: string;
  rows: AdditionalIncomeRow[];
  /** "$3,600 booked and not yet paid. Not counted above." */
  pipelineNote: string | null;
  /** Said when the file's latest paid deal is older than the window. */
  staleNote: string | null;
};

export function readAdditionalIncome(artifact: unknown): AdditionalIncome | null {
  const root = readReportRoot(artifact);
  const raw = root && isRecord(root.additional_income) ? root.additional_income : null;
  const windowLabel = raw ? text(raw.window_label) : null;
  const average = raw ? finite(raw.monthly_average) : null;
  const total = raw ? finite(raw.window_total) : null;
  if (!raw || !windowLabel || average === null || total === null) {
    return null;
  }

  const windowMonths = Array.isArray(raw.window_months) ? raw.window_months.length : 6;
  const monthsWithIncome = finite(raw.months_with_income) ?? 0;
  const pipeline = finite(raw.pipeline_total) ?? 0;
  const latest = text(raw.latest_income_month_label);
  const hasIncomeInWindow = total > 0;

  const rows: AdditionalIncomeRow[] = hasIncomeInWindow
    ? [
        { label: `Total, ${windowLabel}`, value: currency(total) },
        { label: "Months with a payment", value: `${Math.round(monthsWithIncome)} of ${windowMonths}` },
        ...records(raw.top_brands)
          .slice(0, 3)
          .map((brand) => ({ label: text(brand.brand), total: finite(brand.total) }))
          .filter((brand): brand is { label: string; total: number } => brand.label !== null && brand.total !== null)
          .map((brand) => ({ label: `From ${brand.label}`, value: currency(brand.total) })),
      ]
    : [];

  return {
    windowLabel,
    hasIncomeInWindow,
    monthlyAverageLabel: currency(average),
    rows,
    pipelineNote: pipeline > 0 ? `${currency(pipeline)} is booked and not yet paid. It is not counted above.` : null,
    staleNote: hasIncomeInWindow
      ? null
      : latest
        ? `Your deals file shows no paid brand deals in the last six months. The latest was ${latest}.`
        : "Your deals file shows no paid brand deals in the last six months.",
  };
}

export type RiskLevel = "low" | "moderate" | "high";
export type RiskLabels = { churn: RiskLevel | null; platformConcentration: RiskLevel | null };

function riskLevel(value: unknown): RiskLevel | null {
  if (value === "low" || value === "high") {
    return value;
  }
  // The backend's pressure scale says "medium"; readers are told "moderate".
  return value === "moderate" || value === "medium" ? "moderate" : null;
}

export function readRiskLabels(artifact: unknown): RiskLabels | null {
  const root = readReportRoot(artifact);
  const raw = root && isRecord(root.risk_labels) ? root.risk_labels : null;
  return raw ? { churn: riskLevel(raw.churn), platformConcentration: riskLevel(raw.platform_concentration) } : null;
}

export type TierRow = {
  id: string;
  tier: string;
  members: string;
  price: string;
  monthlyRevenue: string;
  revenueShare: string;
  declined: string;
  declinedShare: string;
};

/** Patreon tiers from the member export, largest income first. */
export function readTierRows(artifact: unknown): TierRow[] {
  const root = readReportRoot(artifact);
  const sections = root && isRecord(root.sections) ? root.sections : null;
  const tierHealth = sections && isRecord(sections.tier_health) ? sections.tier_health : null;
  const rows = records(tierHealth?.snapshot_tier_breakdown)
    .map((row) => ({
      tier: text(row.tier),
      members: finite(row.active) ?? 0,
      declined: finite(row.declined) ?? 0,
      revenue: (finite(row.mrr_cents) ?? 0) / 100,
    }))
    .filter((row): row is { tier: string; members: number; declined: number; revenue: number } => row.tier !== null);

  const totalRevenue = rows.reduce((sum, row) => sum + row.revenue, 0);
  const totalDeclined = rows.reduce((sum, row) => sum + row.declined, 0);

  return [...rows]
    .sort((a, b) => b.revenue - a.revenue)
    .map((row, index) => ({
      id: `tier-${index + 1}`,
      tier: row.tier,
      members: Math.round(row.members).toLocaleString("en-US"),
      price: row.members > 0 ? `${currency(row.revenue / row.members)}/mo` : "—",
      monthlyRevenue: currency(row.revenue),
      revenueShare: totalRevenue > 0 ? `${Math.round((row.revenue / totalRevenue) * 100)}%` : "—",
      declined: Math.round(row.declined).toLocaleString("en-US"),
      declinedShare: totalDeclined > 0 ? `${Math.round((row.declined / totalDeclined) * 100)}%` : "—",
    }));
}

export type NarrativeGlance = {
  /** Revenue change, or "Not measured yet". Never a direction that was not measured. */
  growthLabel: string;
  /** What the change is measured against: "vs prior month" or "since 15 Nov 2026". Null when not measured. */
  growthCaption: string | null;
  /** One sentence on the change since the creator's previous report, when that is the measurement. */
  sinceLastReportNote: string | null;
  /** Which export each platform's figures come from, when they are from different months. */
  sourceDatesNote: string | null;
  /** Set when income is worked out from pledges rather than recorded earnings, in the backend's words. */
  revenueEstimateNote: string | null;
  /** Set on a report made before 30 Dec 2026 whose churn figure is the share of declined payments. */
  churnCorrectionNote: string | null;
  /** False when the report found no revenue: income figures are then not shown as $0. */
  hasRevenue: boolean;
  /** e.g. "62% Patreon": a share, shown as a percentage of income. */
  largestPlatformLabel: string | null;
  platformRiskText: string | null;
  churnRiskText: string | null;
  /** The backend's description of the period the figures cover, e.g. "Combined revenue this month — Patreon + Substack (Dec 2026)". */
  periodLabel: string | null;
};

export const CHURN_CORRECTION_NOTE =
  "Correction: this report was made before we fixed how we describe declined payments. Its churn figure is the share of paid Patreon members with a declined payment on the day of the export, not members who cancelled in a month. That figure also counted toward its Business Health score. Run a new report for corrected figures.";

/**
 * A stored report is kept as it was sold. Until 30 Dec 2026 a Patreon member
 * export gave a "churn rate" that was its share of declined payments. Those
 * rows were written with source "snapshot" and confidence "medium"; churn
 * counted from cancellations beside a member count has confidence "high".
 * Newer reports state `churn_definition`.
 */
function usesDeclinedPaymentsAsChurn(root: UnknownRecord | null): boolean {
  const snapshot = root && isRecord(root.metric_snapshot) ? root.metric_snapshot : null;
  const provenance = root && isRecord(root.metric_provenance) ? root.metric_provenance : null;
  const churn = provenance && isRecord(provenance.churn_rate) ? provenance.churn_rate : null;
  if (!snapshot || text(snapshot.churn_definition)) {
    return false;
  }
  const sections = root && isRecord(root.sections) ? root.sections : null;
  const retention = sections && isRecord(sections.subscribers_retention) ? sections.subscribers_retention : null;
  const rows = records(retention?.churn_rates).filter((row) => row.platform === "patreon");
  const isDeclinedShare = (row: UnknownRecord, value: unknown): boolean =>
    row.source === "snapshot" && row.confidence === "medium" && finite(value) !== null;
  return rows.some((row) => isDeclinedShare(row, row.churn_rate)) || Boolean(churn && isDeclinedShare(churn, churn.value));
}

export const NOT_MEASURED_LABEL = "Not measured yet";

export function readNarrativeGlance(artifact: unknown): NarrativeGlance {
  const root = readReportRoot(artifact);
  const sections = root && isRecord(root.sections) ? root.sections : null;
  const revenue = sections && isRecord(sections.revenue_snapshot) ? sections.revenue_snapshot : null;
  const delta = revenue ? finite(revenue.delta) : null;
  const shares = records(sections && isRecord(sections.platform_mix) ? sections.platform_mix.shares : null)
    .map((row) => ({ platform: platformDisplayName(row.platform), share: finite(row.share) ?? 0 }))
    .filter((row) => row.platform)
    .sort((a, b) => b.share - a.share);
  const outlook = sections && isRecord(sections.outlook) ? sections.outlook : null;
  const explanation = (key: string): string | null => (outlook && isRecord(outlook[key]) ? text((outlook[key] as UnknownRecord).explanation) : null);
  const hasRevenue = records(sections && isRecord(sections.platform_mix) ? sections.platform_mix.shares : null).some(
    (row) => (finite(row.revenue) ?? 0) > 0,
  );

  // Month over month when the report has months to compare; otherwise the
  // change since the creator's previous report, which is how someone who
  // uploads a current export each month sees growth at all.
  const history = root && isRecord(root.report_history) ? root.report_history : null;
  const since = history && isRecord(history.since_last_report) ? history.since_last_report : null;
  const sincePct = since ? finite(since.revenue_change_pct) : null;
  const sinceLabel = since ? text(since.label) : null;
  const sinceRevenue = since ? finite(since.net_revenue) : null;
  const signed = (value: number): string => `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
  let growthLabel = NOT_MEASURED_LABEL;
  let growthCaption: string | null = null;
  let sinceLastReportNote: string | null = null;
  if (delta !== null) {
    growthLabel = signed(delta);
    growthCaption = "vs prior month";
  } else if (sincePct !== null && sinceLabel) {
    growthLabel = signed(sincePct);
    growthCaption = `since ${sinceLabel}`;
    const direction = Math.abs(sincePct) < 0.05 ? "level with" : sincePct > 0 ? `up ${sincePct.toFixed(1)}% since` : `down ${Math.abs(sincePct).toFixed(1)}% since`;
    sinceLastReportNote = `Revenue is ${direction} your ${sinceLabel} report${sinceRevenue !== null ? ` (${currency(sinceRevenue)} then)` : ""}.`;
  }
  const alignment = root && isRecord(root.source_alignment) ? root.source_alignment : null;

  return {
    growthLabel,
    growthCaption,
    sinceLastReportNote,
    sourceDatesNote: alignment ? text(alignment.note) : null,
    revenueEstimateNote: root ? text(root.revenue_note) : null,
    churnCorrectionNote: usesDeclinedPaymentsAsChurn(root) ? CHURN_CORRECTION_NOTE : null,
    hasRevenue,
    largestPlatformLabel: hasRevenue && shares.length > 0 ? `${Math.round(shares[0].share * 100)}% ${shares[0].platform}` : null,
    platformRiskText: explanation("platform_risk_outlook"),
    churnRiskText: explanation("churn_outlook"),
    periodLabel: root ? text(root.trend_history_label) : null,
  };
}

export type ReportNarrativePageModel = {
  narrative: ReportNarrative;
  health: BusinessHealth | null;
  /** Set when the backend sent Business Health with no score and said why. */
  healthNotScoredReason: string | null;
  riskLabels: RiskLabels | null;
  tierRows: TierRow[];
  glance: NarrativeGlance;
  additionalIncome: AdditionalIncome | null;
};

/** Everything the report page shows from the backend's written report, or null for older reports. */
export function buildReportNarrativePageModel(artifact: unknown): ReportNarrativePageModel | null {
  const narrative = readReportNarrative(artifact);
  if (!narrative) {
    return null;
  }
  return {
    narrative,
    health: readBusinessHealth(artifact),
    healthNotScoredReason: readBusinessHealthNotScoredReason(artifact),
    riskLabels: readRiskLabels(artifact),
    tierRows: readTierRows(artifact),
    glance: readNarrativeGlance(artifact),
    additionalIncome: readAdditionalIncome(artifact),
  };
}
