"use client"

import { useMemo, useState } from "react"
import { Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/copy-button"
import { LatencyValue } from "@/components/latency-meter"
import type { BulkItem, CheckResult } from "@/lib/types"
import { accountState, buildM3uUrl, expTimestamp } from "@/lib/xtream"
import { flagEmoji, hostOf } from "@/lib/format"
import { cn } from "@/lib/utils"

type Group = "working" | "login" | "down" | "other"

function groupOf(r?: CheckResult): Group | null {
  if (!r) return null
  if (r.status === "valid") return "working"
  if (r.status === "invalid_credentials") return "login"
  if (r.status === "unreachable") return "down"
  return "other"
}

const groupLabel: Record<Group, string> = {
  working: "Login works",
  login: "Wrong login",
  down: "Down",
  other: "Other",
}
const groupDot: Record<Group, string> = {
  working: "bg-signal-good",
  login: "bg-signal-fair",
  down: "bg-signal-poor",
  other: "bg-muted-foreground",
}

function statusText(item: BulkItem): string {
  if (item.state === "pending") return "Waiting"
  if (item.state === "checking") return "Checking…"
  const r = item.result
  if (r?.status === "valid" && r.userInfo) {
    const s = accountState(r.userInfo)
    return s === "active" ? "Active" : s.charAt(0).toUpperCase() + s.slice(1)
  }
  if (r?.status === "rate_limited") return "Rate limited"
  if (r?.status === "bad_response") return "Odd answer"
  const g = groupOf(r)
  return g ? groupLabel[g] : "—"
}

function medianOf(item: BulkItem): number | undefined {
  return item.latency?.kind === "ok" ? item.latency.stats.median : undefined
}

export function BulkResults({
  items,
  username,
  password,
  running,
  onOpen,
}: {
  items: BulkItem[]
  username: string
  password: string
  running: boolean
  onOpen: (serverUrl: string) => void
}) {
  const [filter, setFilter] = useState<Group | "all">("all")
  const [byLatency, setByLatency] = useState(false)

  const counts = useMemo(() => {
    const c: Record<Group, number> = { working: 0, login: 0, down: 0, other: 0 }
    for (const i of items) {
      const g = groupOf(i.result)
      if (g) c[g]++
    }
    return c
  }, [items])

  const done = items.filter((i) => i.result).length
  const shown = useMemo(() => {
    let list = filter === "all" ? items : items.filter((i) => groupOf(i.result) === filter)
    if (byLatency) {
      list = [...list].sort((a, b) => (medianOf(a) ?? Infinity) - (medianOf(b) ?? Infinity))
    }
    return list
  }, [items, filter, byLatency])

  const working = items.filter((i) => i.result?.status === "valid")
  const m3uLinks = working
    .map((i) => buildM3uUrl({ serverUrl: i.result?.serverUrl ?? i.serverUrl, username, password }))
    .join("\n")

  function exportCsv() {
    const header = ["server", "result", "ip", "country", "latency_ms", "jitter_ms", "expires", "max_connections", "detail"]
    const rows = items.map((i) => {
      const r = i.result
      const ts = expTimestamp(r?.userInfo?.exp_date)
      return [
        i.serverUrl,
        r?.status ?? "",
        r?.resolvedIp ?? "",
        r?.geoInfo?.countryCode ?? "",
        medianOf(i) ?? "",
        i.latency?.kind === "ok" ? i.latency.stats.jitter : "",
        ts ? new Date(ts * 1000).toISOString().slice(0, 10) : "",
        r?.userInfo?.max_connections ?? "",
        r?.errorMessage ?? "",
      ]
    })
    const csv = [header, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `xtream-check-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const filters: (Group | "all")[] = ["all", ...(["working", "login", "down", "other"] as Group[]).filter((g) => counts[g] > 0)]

  return (
    <section className="overflow-hidden rounded-xl bg-card ring-1 ring-border" aria-label="Results">
      <div className="flex flex-col gap-3 px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">
            {running ? `Checking ${done} of ${items.length}…` : `${items.length} servers checked`}
          </h2>
          <div className="flex gap-2">
            <CopyButton
              value={m3uLinks}
              label={`Copy ${working.length} M3U link${working.length === 1 ? "" : "s"}`}
              className={working.length === 0 ? "pointer-events-none opacity-50" : undefined}
            />
            <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={done === 0}>
              <Download /> CSV
            </Button>
          </div>
        </div>

        <div
          className="h-1 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={done}
        >
          <div className="h-full bg-primary transition-[width]" style={{ width: `${(done / Math.max(1, items.length)) * 100}%` }} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter">
            {filters.map((f) => (
              <Button
                key={f}
                type="button"
                size="sm"
                variant={filter === f ? "secondary" : "ghost"}
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
              >
                {f === "all" ? `All ${items.length}` : `${groupLabel[f]} ${counts[f]}`}
              </Button>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            variant={byLatency ? "secondary" : "ghost"}
            onClick={() => setByLatency((v) => !v)}
            aria-pressed={byLatency}
          >
            Fastest first
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto border-t border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="px-5 py-2 font-medium">Server</th>
              <th className="px-3 py-2 font-medium">Result</th>
              <th className="px-3 py-2 font-medium">Location</th>
              <th className="px-3 py-2 text-right font-medium">Your latency</th>
              <th className="px-5 py-2"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((item) => {
              const g = groupOf(item.result)
              const geo = item.result?.geoInfo
              return (
                <tr key={item.id} className={cn(item.state === "checking" && "animate-pulse")}>
                  <td className="max-w-56 px-5 py-2.5">
                    <span className="block truncate font-mono text-xs" title={item.serverUrl}>
                      {hostOf(item.serverUrl)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2" title={item.result?.errorMessage}>
                      <span className={cn("size-2 rounded-full", g ? groupDot[g] : "bg-muted")} />
                      {statusText(item)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                    {geo ? `${flagEmoji(geo.countryCode)} ${geo.countryCode ?? ""}` : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <LatencyValue result={item.latency} measuring={item.state === "measuring"} />
                  </td>
                  <td className="px-5 py-2.5 text-right">
                    {item.result && item.result.status !== "unreachable" && (
                      <Button type="button" size="sm" variant="ghost" onClick={() => onOpen(item.serverUrl)}>
                        Details
                      </Button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
