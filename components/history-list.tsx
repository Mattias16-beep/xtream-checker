"use client"

import { RotateCw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { HistoryEntry, HistoryEntrySingle } from "@/lib/types"
import { flagEmoji, formatExpDate, formatRelativeTime, hostOf } from "@/lib/format"
import { cn } from "@/lib/utils"

function singleSummary(e: HistoryEntrySingle): { dot: string; text: string } {
  switch (e.status) {
    case "valid": {
      const s = (e.accountStatus ?? "").toLowerCase()
      const ok = s === "active" || s === ""
      return {
        dot: ok ? "bg-signal-good" : "bg-signal-poor",
        text: ok ? `Active, expires ${formatExpDate(e.expDate)}` : `Login works, ${s}`,
      }
    }
    case "invalid_credentials":
      return { dot: "bg-signal-fair", text: "Wrong username or password" }
    case "unreachable":
      return { dot: "bg-signal-poor", text: "Server unreachable" }
    default:
      return { dot: "bg-muted-foreground", text: "Unexpected answer" }
  }
}

export function HistoryList({
  entries,
  onRun,
  onClear,
  disabled,
}: {
  entries: HistoryEntry[]
  onRun: (entry: HistoryEntry) => void
  onClear: () => void
  disabled: boolean
}) {
  if (entries.length === 0) return null

  return (
    <section className="flex flex-col gap-2" aria-label="Recent checks">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted-foreground">Recent checks</h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>
          <Trash2 /> Clear
        </Button>
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-xl ring-1 ring-border">
        {entries.map((e) => {
          const summary =
            e.type === "single"
              ? singleSummary(e)
              : {
                  dot: e.valid > 0 ? "bg-signal-good" : "bg-signal-poor",
                  text: `${e.valid} of ${e.count} servers accept the login`,
                }
          const title =
            e.type === "single" ? hostOf(e.serverUrl) : `${e.count} servers`
          return (
            <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className={cn("size-2 shrink-0 rounded-full", summary.dot)} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">
                  <span className={e.type === "single" ? "font-mono" : undefined}>{title}</span>
                  <span className="text-muted-foreground"> as {e.username}</span>
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {summary.text}
                  {e.type === "single" && e.countryCode && `, ${flagEmoji(e.countryCode)} ${e.countryCode}`}
                  {e.type === "single" && e.latencyMs !== undefined && `, ${e.latencyMs} ms`}
                </span>
              </div>
              <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                {formatRelativeTime(e.timestamp)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => onRun(e)}
                disabled={disabled}
                aria-label={`Check ${title} again`}
                title="Check again"
              >
                <RotateCw />
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
