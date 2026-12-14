"use client"

import { useState } from "react"
import { LoaderCircle, Terminal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { CopyButton } from "@/components/copy-button"
import { LatencyValue } from "@/components/latency-meter"
import type { LatencyResult, ProbeResult } from "@/lib/types"
import { normalizeServerUrl } from "@/lib/xtream"
import { flagEmoji } from "@/lib/format"
import { probeTargets } from "@/lib/api-client"
import { measureLatency } from "@/lib/latency-client"
import { useLocalStorage } from "@/lib/use-local-storage"

const MAX = 20

interface Row {
  input: string
  probe?: ProbeResult
  latency?: LatencyResult
  measuring: boolean
}

export function LatencyTab() {
  const [text, setText] = useLocalStorage("xc-latency-targets", "")
  const [rows, setRows] = useState<Row[]>([])
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const targets = [...new Set(text.split(/[\n,;\s]+/).map((t) => t.trim()).filter(Boolean))]
  const tooMany = targets.length > MAX
  const list = targets.slice(0, MAX)
  const firstUrl = list[0] ? normalizeServerUrl(list[0]) : null
  const mtrHost = firstUrl ? new URL(firstUrl).hostname : "domain.com"
  const cli = `npm run latency -- ${list.flatMap((t) => normalizeServerUrl(t) ?? []).join(" ") || "http://domain.com:8080"}`

  async function run() {
    if (list.length === 0) return
    setRunning(true)
    setError(null)
    setRows(list.map((input) => ({ input, measuring: true })))
    let probes: ProbeResult[] = []
    try {
      probes = await probeTargets(list)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lookup failed.")
    }
    setRows(list.map((input, i) => ({ input, probe: probes[i], measuring: true })))

    // One server at a time so the measurements don't compete for your bandwidth.
    for (let i = 0; i < list.length; i++) {
      const url = normalizeServerUrl(list[i])
      const latency: LatencyResult = url ? await measureLatency(url, { samples: 5 }) : { kind: "failed" }
      setRows((prev) => prev.map((r, j) => (j === i ? { ...r, latency, measuring: false } : r)))
    }
    setRunning(false)
  }

  const anyBlocked = rows.some((r) => r.latency?.kind === "blocked")

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-prose text-sm text-muted-foreground">
        Compare servers before choosing one: where they are hosted, and how fast they answer your connection.
      </p>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="targets">Servers, domains or IPs, one per line</Label>
        <textarea
          id="targets"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"http://server1.com:8080\nserver2.net:80\n51.178.24.44:8080"}
          disabled={running}
          spellCheck={false}
          className="min-h-28 w-full resize-y rounded-lg border border-input bg-input/30 px-3 py-2 font-mono text-xs placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        />
        {tooMany && <p className="text-xs text-signal-fair">Only the first {MAX} of {targets.length} are tested.</p>}
      </div>

      <Button type="button" size="lg" className="h-10 sm:w-fit sm:px-6" onClick={run} disabled={running || list.length === 0}>
        {running && <LoaderCircle className="animate-spin" />}
        {running ? "Measuring…" : `Measure ${list.length || ""} server${list.length === 1 ? "" : "s"}`}
      </Button>

      {error && <p className="text-sm text-signal-poor">{error}</p>}

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="px-5 py-2 font-medium">Server</th>
                <th className="px-3 py-2 font-medium">IP</th>
                <th className="px-3 py-2 font-medium">Location</th>
                <th className="px-3 py-2 font-medium">Hosting</th>
                <th className="px-5 py-2 text-right font-medium">Your latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r, i) => {
                const g = r.probe?.geoInfo
                return (
                  <tr key={i}>
                    <td className="max-w-48 px-5 py-2.5">
                      <span className="block truncate font-mono text-xs" title={r.input}>
                        {r.probe?.hostname ?? r.input}
                      </span>
                      {r.probe?.error && <span className="block text-xs text-signal-poor">{r.probe.error}</span>}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {r.probe?.resolvedIp ?? "—"}
                    </td>
                    <td className="max-w-44 px-3 py-2.5">
                      <span className="block truncate text-xs">
                        {g ? `${flagEmoji(g.countryCode)} ${[g.city, g.country].filter(Boolean).join(", ")}` : "—"}
                      </span>
                    </td>
                    <td className="max-w-44 px-3 py-2.5">
                      <span className="block truncate text-xs text-muted-foreground" title={g?.as}>
                        {g?.isp ?? "—"}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-right whitespace-nowrap">
                      <LatencyValue result={r.latency} measuring={r.measuring} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <aside className="flex flex-col gap-3 rounded-xl border border-dashed border-border px-5 py-4">
        <h2 className="text-sm font-medium">
          {anyBlocked ? "Your browser blocked some measurements" : "For the most accurate numbers"}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          {anyBlocked
            ? "Browsers won't contact http:// servers from this secure page. "
            : ""}
          The command-line tool measures from your computer: TCP round trips (closest to a ping), jitter, packet loss,
          and with your login, the real download speed of a live channel.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-muted px-3 py-2 font-mono text-xs">
            <Terminal className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{cli}</span>
          </code>
          <CopyButton value={cli} />
        </div>
        <p className="text-xs text-muted-foreground">
          Run it from the project folder. Add <span className="font-mono">--user NAME --pass PASS --stream</span> to
          test playback speed. <span className="font-mono">sudo mtr {mtrHost}</span> shows
          the route hop by hop.
        </p>
      </aside>
    </div>
  )
}
