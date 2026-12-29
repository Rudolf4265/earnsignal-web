'use client'

import { useState, useEffect, useRef } from 'react'
import { Container, cn } from '@earnsigma/ui'
import { SAMPLE_REPORT } from '@/src/lib/sample-report/sample-report'
import {
  marketingSectionClass,
  marketingEyebrowClass,
  marketingPremiumCardClass,
  marketingPremiumCardOverlayClass,
  marketingTopShineClass,
  marketingPillClass,
} from './marketing-visuals'

const TAB_DURATION = 4000

const TAB_LABELS = ['Business Summary', 'Next Actions', 'Business Health', 'Platform Mix', 'Key Findings']

export function SampleReportTabs() {
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const [started, setStarted] = useState(false)
  const [sweepKey, setSweepKey] = useState(0)
  const sectionRef = useRef<HTMLElement>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setStarted(true) },
      { threshold: 0.25 }
    )
    const el = sectionRef.current
    if (el) obs.observe(el)
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    if (!started || paused) return
    timerRef.current = setInterval(() => {
      setActive(a => {
        const next = (a + 1) % TAB_LABELS.length
        setSweepKey(k => k + 1)
        return next
      })
    }, TAB_DURATION)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [started, paused])

  const handleTabClick = (i: number) => {
    if (timerRef.current) clearInterval(timerRef.current)
    setActive(i)
    setSweepKey(k => k + 1)
    setPaused(false)
    setStarted(true)
  }

  return (
    <section
      ref={sectionRef}
      className={cn(marketingSectionClass, 'pb-20 sm:pb-24 lg:pb-28')}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => { setPaused(false); setSweepKey(k => k + 1) }}
      data-testid="marketing-sample-report-tabs"
    >
      <Container>
        <div className="max-w-2xl mb-10">
          <p className={cn('relative', marketingEyebrowClass)}>SAMPLE OUTPUT</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-[2rem]">
            What an EarnSigma report actually shows
          </h2>
          <p className="mt-4 text-base leading-relaxed text-brand-text-secondary">
            {SAMPLE_REPORT.creatorNote}
          </p>
        </div>

        {/* Tab bar */}
        <div className="relative mb-10 border-b overflow-x-auto" style={{ borderColor: 'rgba(255,255,255,0.09)', scrollbarWidth: 'none' }}>
          <div className="flex min-w-max">
            {TAB_LABELS.map((label, i) => (
              <button
                key={label}
                onClick={() => handleTabClick(i)}
                className={cn(
                  'relative whitespace-nowrap px-5 py-3 text-[13px] font-semibold transition-colors',
                  active === i ? 'text-white' : 'text-brand-text-muted hover:text-brand-text-secondary'
                )}
              >
                {label}
                {active === i && (
                  <span
                    key={sweepKey}
                    className={cn('tab-sweep', started && !paused ? 'playing' : 'instant')}
                    style={{ '--tab-dur': `${TAB_DURATION}ms` } as React.CSSProperties}
                  />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Panels */}
        <div className={cn(marketingPremiumCardClass, 'p-0 overflow-hidden')}>
          <div className={marketingPremiumCardOverlayClass} />
          <div className={marketingTopShineClass} />

          {/* Header */}
          <div className="relative border-b px-6 py-4 flex items-center justify-between" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-accent-teal">{TAB_LABELS[active]}</p>
            <span className={cn(marketingPillClass, 'text-[10px]')}>Sample Report</span>
          </div>

          <div className="relative p-6 sm:p-7 min-h-[320px]">
            {active === 0 && <PanelSummary />}
            {active === 1 && <PanelItems items={narrative.actions} />}
            {active === 2 && <PanelBars rows={health.measured.map((part) => ({ label: part.label, value: part.scoreLabel, percent: Number.parseInt(part.scoreLabel, 10), note: part.valueLabel }))} note={health.notMeasuredNote} />}
            {active === 3 && <PanelBars rows={platforms.map((row) => ({ label: row.name, value: `${row.percent}%`, percent: row.percent, note: `${row.income} a month` }))} note="Share of subscription income. Brand deals are reported separately." />}
            {active === 4 && <PanelItems items={narrative.findings.slice(0, 4)} />}
          </div>
        </div>
      </Container>
    </section>
  )
}

const { narrative, health, platforms, monthlyIncome, paidSubscribers } = SAMPLE_REPORT

const panelCard = 'rounded-xl border border-white/[0.07] bg-brand-panel/30 p-4'

function PanelSummary() {
  return (
    <div>
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { label: 'Subscription income a month', value: monthlyIncome },
          { label: 'Paid subscribers', value: paidSubscribers },
          { label: 'Business Health', value: health.scoreLabel },
        ].map(chip => (
          <div key={chip.label} className={panelCard}>
            <p className="mb-1.5 text-xs text-brand-text-muted">{chip.label}</p>
            <p className="text-2xl font-bold tracking-tight text-white">{chip.value}</p>
          </div>
        ))}
      </div>
      <p className="text-sm leading-relaxed text-brand-text-secondary">{narrative.summary[0]}</p>
    </div>
  )
}

function PanelItems({ items }: { items: { id: string; title: string; detail: string; timeframe?: string | null }[] }) {
  return (
    <ul className="space-y-3.5">
      {items.map(item => (
        <li key={item.id} className={panelCard}>
          {item.timeframe ? <p className="mb-1 text-xs font-semibold text-brand-accent-teal">{item.timeframe}</p> : null}
          <p className="text-sm font-bold leading-snug text-white">{item.title}</p>
          {item.detail ? <p className="mt-1.5 text-[12.5px] leading-relaxed text-brand-text-muted">{item.detail}</p> : null}
        </li>
      ))}
    </ul>
  )
}

function PanelBars({ rows, note }: { rows: { label: string; value: string; percent: number; note: string }[]; note: string | null }) {
  return (
    <div className="space-y-4">
      {rows.map(row => (
        <div key={row.label}>
          <div className="mb-1.5 flex justify-between text-sm">
            <span className="text-brand-text-secondary">{row.label}</span>
            <strong className="text-white">{row.value}</strong>
          </div>
          <div className="h-1.5 rounded-full bg-white/[0.08]">
            <div className="h-full rounded-full bg-gradient-to-r from-brand-accent-blue/60 to-brand-accent-teal/80" style={{ width: `${row.percent}%` }} />
          </div>
          <p className="mt-1 text-xs text-brand-text-muted">{row.note}</p>
        </div>
      ))}
      {note ? <p className="text-xs leading-relaxed text-brand-text-muted">{note}</p> : null}
    </div>
  )
}
