import Link from "next/link";
import { marketingCtas, publicUrls } from "@earnsigma/config";
import { Container, buttonClassName, cn } from "@earnsigma/ui";
import { SAMPLE_REPORT as R } from "@/src/lib/sample-report/sample-report";
import { appBaseUrl } from "@/src/lib/urls";
import { SampleReportSection, SectionHeading, SectionLabel } from "./SampleReportSection";

const primaryCtaHref = `${appBaseUrl}${marketingCtas.startTrial.appPath}?plan=report`;

const CARD_CLASS =
  "sample-report-card rounded-2xl border border-brand-border/70 bg-[linear-gradient(165deg,rgba(17,34,69,0.9),rgba(11,24,50,0.84))] p-5 sm:p-6";

function Meter({ percent }: { percent: number }) {
  return (
    <div className="h-1.5 rounded-full bg-brand-panel-muted/80" aria-hidden="true">
      <div className="h-full rounded-full bg-brand-accent-teal" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-brand-text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold text-white">{value}</p>
    </div>
  );
}

function TitledList({ items }: { items: { id: string; title: string; detail: string; timeframe?: string | null }[] }) {
  return (
    <ol className="mt-8 grid gap-4 lg:grid-cols-2">
      {items.map((item) => (
        <li key={item.id} className={CARD_CLASS}>
          {item.timeframe ? (
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-accent-teal">{item.timeframe}</p>
          ) : null}
          <h3 className="text-base font-semibold leading-snug text-white">{item.title}</h3>
          {item.detail ? <p className="mt-2 text-sm leading-relaxed text-brand-text-secondary">{item.detail}</p> : null}
        </li>
      ))}
    </ol>
  );
}

/** Prints the sample. Every figure and every finding is read from the engine's output; none is written here. */
export function SampleReportPage() {
  return (
    <div className="sample-report-root" data-testid="sample-report">
      <section
        className="sample-report-section pb-16 pt-16 sm:pb-20 sm:pt-20"
        style={{ background: "radial-gradient(circle at 18% 0%, rgba(59,130,246,0.13) 0%, transparent 50%), var(--es-color-bg)" }}
      >
        <Container>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-accent-teal">Sample report</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-5xl">{R.creatorName}</h1>
          <p className="mt-3 max-w-2xl text-base text-brand-text-secondary" data-testid="sample-report-provenance">
            {R.creatorNote}
          </p>
          <p className="mt-10 max-w-3xl text-2xl font-semibold leading-snug text-white">{R.narrative.headline}</p>
          <div className={cn(CARD_CLASS, "mt-8 grid grid-cols-2 gap-6 lg:grid-cols-4")}>
            <Fact label={`Subscription income, ${R.periodLabel}`} value={R.monthlyIncome} />
            <Fact label="Paid subscribers" value={R.paidSubscribers} />
            <Fact label={R.health.title} value={R.health.scoreLabel} />
            <Fact label="Growth" value={R.glance.growthLabel} />
          </div>
          {R.glance.revenueEstimateNote ? (
            <p className="mt-4 max-w-3xl text-xs leading-relaxed text-brand-text-muted">{R.glance.revenueEstimateNote}</p>
          ) : null}
        </Container>
      </section>

      <SampleReportSection>
        <Container>
          <SectionLabel>Executive summary</SectionLabel>
          <SectionHeading>The state of the business</SectionHeading>
          <div className="mt-6 max-w-3xl space-y-4 text-base leading-relaxed text-brand-text-secondary">
            {R.narrative.summary.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </Container>
      </SampleReportSection>

      <SampleReportSection>
        <Container>
          <SectionLabel>What to do next</SectionLabel>
          <SectionHeading>Action plan</SectionHeading>
          <TitledList items={R.narrative.actions} />
          {R.narrative.opportunities.length > 0 ? (
            <>
              <SectionHeading className="mt-14">Opportunity</SectionHeading>
              <TitledList items={R.narrative.opportunities} />
            </>
          ) : null}
        </Container>
      </SampleReportSection>

      <SampleReportSection>
        <Container>
          <SectionLabel>What the files show</SectionLabel>
          <SectionHeading>Key findings</SectionHeading>
          <TitledList items={R.narrative.findings} />
        </Container>
      </SampleReportSection>

      <SampleReportSection>
        <Container>
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              <SectionHeading>Business Health</SectionHeading>
              <p className="mt-3 text-sm text-brand-text-secondary">
                {R.health.scoreLabel}, {R.health.bandLabel?.toLowerCase()}
              </p>
              <ul className="mt-6 space-y-5">
                {R.health.measured.map((part) => (
                  <li key={part.key}>
                    <div className="mb-2 flex justify-between text-sm text-white">
                      <span>{part.label}</span>
                      <span>{part.scoreLabel}</span>
                    </div>
                    <Meter percent={Number.parseInt(part.scoreLabel, 10)} />
                    <p className="mt-1.5 text-xs text-brand-text-muted">{part.valueLabel}</p>
                  </li>
                ))}
              </ul>
              {R.health.notMeasuredNote ? (
                <p className="mt-6 text-xs leading-relaxed text-brand-text-muted">{R.health.notMeasuredNote}</p>
              ) : null}
            </div>
            <div>
              <SectionHeading>Where the income comes from</SectionHeading>
              <ul className="mt-6 space-y-5">
                {R.platforms.map((platform) => (
                  <li key={platform.name}>
                    <div className="mb-2 flex justify-between text-sm text-white">
                      <span>{platform.name}</span>
                      <span>
                        {platform.income} · {platform.percent}%
                      </span>
                    </div>
                    <Meter percent={platform.percent} />
                  </li>
                ))}
              </ul>
              <div className={cn(CARD_CLASS, "mt-8")}>
                <h3 className="text-base font-semibold text-white">Brand deals: {R.additionalIncome.monthlyAverageLabel} a month on average</h3>
                <dl className="mt-3 space-y-2 text-sm">
                  {R.additionalIncome.rows.map((row) => (
                    <div key={row.label} className="flex justify-between gap-4">
                      <dt className="text-brand-text-secondary">{row.label}</dt>
                      <dd className="text-white">{row.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs leading-relaxed text-brand-text-muted">
                  Kept apart from subscription income. {R.additionalIncome.pipelineNote}
                </p>
              </div>
            </div>
          </div>
        </Container>
      </SampleReportSection>

      <SampleReportSection>
        <Container>
          <SectionHeading>Patreon tiers</SectionHeading>
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="text-xs text-brand-text-muted">
                <tr>
                  {["Tier", "Members", "Income a month", "Share of tier income", "Declined payments"].map((heading) => (
                    <th key={heading} scope="col" className="border-b border-brand-border/60 py-3 pr-4 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-brand-text-secondary">
                {R.tierRows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row" className="border-b border-brand-border/40 py-3 pr-4 font-medium text-white">
                      {row.tier}
                    </th>
                    <td className="border-b border-brand-border/40 py-3 pr-4">{row.members}</td>
                    <td className="border-b border-brand-border/40 py-3 pr-4">{row.monthlyRevenue}</td>
                    <td className="border-b border-brand-border/40 py-3 pr-4">{row.revenueShare}</td>
                    <td className="border-b border-brand-border/40 py-3 pr-4">{row.declined}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Container>
      </SampleReportSection>

      <section
        id="sample-report-cta"
        className="sample-report-footer-cta border-t border-brand-border/60 py-20 text-center"
        style={{ background: "radial-gradient(circle at 50% 0%, rgba(59,130,246,0.12) 0%, transparent 52%), var(--es-color-bg)" }}
      >
        <Container>
          <div className="mx-auto max-w-xl">
            <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Get this clarity for your own business.</h2>
            <p className="mt-4 text-base leading-relaxed text-brand-text-secondary">
              Upload your data. We validate it free. You only pay when you generate a report.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3.5">
              <a
                href={primaryCtaHref}
                className={buttonClassName({
                  variant: "primary",
                  className:
                    "rounded-xl border-brand-accent-emerald/50 bg-[linear-gradient(120deg,rgba(29,78,216,0.98),rgba(47,217,197,0.9))] px-7 py-3.5 text-sm font-semibold text-white shadow-brand-glow hover:brightness-110",
                })}
              >
                Generate my private report — $25
              </a>
              <Link
                href={publicUrls.pricing}
                className={buttonClassName({
                  variant: "secondary",
                  className:
                    "rounded-xl border-brand-border-strong/70 bg-brand-panel/70 px-5 py-3.5 text-sm text-brand-text-secondary hover:bg-brand-panel hover:text-white",
                })}
              >
                See pricing
              </Link>
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}
