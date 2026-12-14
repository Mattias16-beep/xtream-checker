"use client"

import { LoaderCircle, RotateCw, Terminal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/copy-button"
import type { LatencyResult, LatencyStats } from "@/lib/types"
import { latencyTone } from "@/lib/xtream"
import { toneBg, toneText } from "@/lib/format"
import { cliCommand } from "@/lib/latency-client"
import { cn } from "@/lib/utils"

const toneWord = { good: "Excellent", fair: "Acceptable", poor: "High" } as const

/** One bar per sample: you see at a glance whether the line is steady or spiky. */
function SampleBars({ stats }: { stats: LatencyStats }) {
  const ceiling = Math.max(stats.max, 100)
  const failed = stats.attempts - stats.samples.length
  return (
    <div className="flex h-12 items-end gap-1" aria-hidden>
      {stats.samples.map((ms, i) => (
        <div
          key={i}
          className={cn("w-2.5 rounded-sm", toneBg[latencyTone(ms)])}
          style={{ height: `${Math.max(8, (ms / ceiling) * 100)}%` }}
          title={`${Math.round(ms)} ms`}
        />
      ))}
      {Array.from({ length: failed }, (_, i) => (
        <div key={`f${i}`} className="h-full w-2.5 rounded-sm border border-dashed border-signal-poor/60" title="No answer" />
      ))}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-sm tabular">{value}</span>
    </div>
  )
}

export function LatencyMeter({
  serverUrl,
  result,
  measuring,
  onMeasure,
  compact = false,
}: {
  serverUrl: string
  result?: LatencyResult
  measuring: boolean
  onMeasure?: () => void
  compact?: boolean
}) {
  const again = onMeasure && !measuring && (
    <Button type="button" variant="ghost" size="sm" onClick={onMeasure}>
      <RotateCw /> Measure again
    </Button>
  )

  if (measuring || !result) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" /> Measuring from your connection…
      </div>
    )
  }

  if (result.kind === "blocked") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          Your browser won&apos;t contact an <span className="font-mono">http://</span> server from this secure
          page, so your latency can&apos;t be measured here. Run this from the project folder on your computer:
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-muted px-3 py-2 font-mono text-xs">
            <Terminal className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{cliCommand(serverUrl)}</span>
          </code>
          <CopyButton value={cliCommand(serverUrl)} />
        </div>
        {!compact && (
          <p className="text-xs text-muted-foreground">
            Or open the app with <span className="font-mono">npm run dev</span> at http://localhost:3000, where the
            browser measurement works.
          </p>
        )}
      </div>
    )
  }

  if (result.kind === "failed") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-signal-poor">No answer from your connection within 4 s.</p>
        {again}
      </div>
    )
  }

  const { stats } = result
  const tone = latencyTone(stats.median)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <div className="flex flex-col">
          <span className={cn("font-mono text-5xl leading-none font-medium tabular", toneText[tone])}>
            {stats.median}
            <span className="ml-1 text-xl text-muted-foreground">ms</span>
          </span>
          <span className="mt-1.5 text-xs text-muted-foreground">
            {toneWord[tone]}, median of {stats.samples.length} round trips
          </span>
        </div>
        <SampleBars stats={stats} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex gap-6">
          <Stat label="Best" value={`${stats.min} ms`} />
          <Stat label="Worst" value={`${stats.max} ms`} />
          <Stat label="Jitter" value={`${stats.jitter} ms`} />
          <Stat label="Lost" value={`${Math.round(stats.loss * 100)} %`} />
        </div>
        {again}
      </div>
    </div>
  )
}

/** Small inline version for tables. */
export function LatencyValue({ result, measuring }: { result?: LatencyResult; measuring?: boolean }) {
  if (measuring) return <LoaderCircle className="size-3.5 animate-spin text-muted-foreground" />
  if (!result) return <span className="text-muted-foreground">—</span>
  if (result.kind === "blocked")
    return (
      <span className="text-muted-foreground" title="Blocked by the browser (http server on an https page)">
        blocked
      </span>
    )
  if (result.kind === "failed") return <span className="text-signal-poor">no answer</span>
  const { median, jitter } = result.stats
  return (
    <span className={cn("font-mono tabular", toneText[latencyTone(median)])} title={`jitter ${jitter} ms`}>
      {median} ms
    </span>
  )
}
