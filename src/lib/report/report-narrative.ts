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
  bandLabel: string | null;
  confidence: string | null;
  measured: BusinessHealthComponent[];
  /** Named, never scored: these need more than one month of data. */
  notMeasured: string[];
};

const BAND_LABELS: Record<string, string> = { strong: "Strong", solid: "Solid", mixed: "Mixed", at_risk: "At risk" };

export function readBusinessHealth(artifact: unknown): BusinessHealth | null {
  const root = readReportRoot(artifact);
  const raw = root && isRecord(root.business_health) ? root.business_health : null;
  const score = raw ? finite(raw.score) : null;
  if (!raw || score === null) {
    return null;
  }

  const components = records(raw.components);
  return {
    version: text(raw.version),
    score,
    scoreLabel: `${Math.round(score)}/100`,
    bandLabel: BAND_LABELS[String(raw.band ?? "")] ?? null,
    confidence: text(raw.confidence),
    measured: components
      .filter((component) => component.measured === true && finite(component.score) !== null && text(component.label))
      .map((component) => ({
        key: String(component.key ?? component.label),
        label: text(component.label) as string,
        scoreLabel: `${Math.round(finite(component.score) as number)}/100`,
        valueLabel: text(component.value_label) ?? "",
      })),
    notMeasured: components
      .filter((component) => component.measured !== true)
      .map((component) => text(component.label))
      .filter((label): label is string => label !== null),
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
  /** Month-over-month revenue change, or "Not measured yet". Never a direction that was not measured. */
  growthLabel: string;
  /** e.g. "62% Patreon": a share, shown as a percentage of income. */
  largestPlatformLabel: string | null;
  platformRiskText: string | null;
  churnRiskText: string | null;
  /** The backend's description of the period the figures cover, e.g. "Combined revenue this month — Patreon + Substack (Dec 2026)". */
  periodLabel: string | null;
};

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

  return {
    growthLabel: delta === null ? NOT_MEASURED_LABEL : `${delta > 0 ? "+" : ""}${delta.toFixed(1)}%`,
    largestPlatformLabel: shares.length > 0 ? `${Math.round(shares[0].share * 100)}% ${shares[0].platform}` : null,
    platformRiskText: explanation("platform_risk_outlook"),
    churnRiskText: explanation("churn_outlook"),
    periodLabel: root ? text(root.trend_history_label) : null,
  };
}

export type ReportNarrativePageModel = {
  narrative: ReportNarrative;
  health: BusinessHealth | null;
  riskLabels: RiskLabels | null;
  tierRows: TierRow[];
  glance: NarrativeGlance;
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
    riskLabels: readRiskLabels(artifact),
    tierRows: readTierRows(artifact),
    glance: readNarrativeGlance(artifact),
  };
}
