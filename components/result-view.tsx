"use client"

import { useState } from "react"
import { CircleCheck, CircleX, LoaderCircle, TriangleAlert, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/copy-button"
import { LatencyMeter } from "@/components/latency-meter"
import type { CatalogCount, CatalogInfo, CheckResult, LatencyResult, XtreamCredentials } from "@/lib/types"
import { accountState, buildM3uUrl, buildXmltvUrl, daysLeft, expTimestamp, type AccountState } from "@/lib/xtream"
import { flagEmoji, formatExpDate } from "@/lib/format"
import { fetchCatalog } from "@/lib/api-client"
import { cn } from "@/lib/utils"

type Tone = "good" | "fair" | "poor" | "neutral"

const toneRule: Record<Tone, string> = {
  good: "border-l-signal-good",
  fair: "border-l-signal-fair",
  poor: "border-l-signal-poor",
  neutral: "border-l-muted-foreground",
}
const toneIcon: Record<Tone, string> = {
  good: "text-signal-good",
  fair: "text-signal-fair",
  poor: "text-signal-poor",
  neutral: "text-muted-foreground",
}

interface Verdict {
  tone: Tone
  title: string
  detail?: string
}

const accountVerdicts: Record<AccountState, (status?: string) => Verdict> = {
  active: () => ({ tone: "good", title: "Account active" }),
  expired: () => ({ tone: "poor", title: "Login works, but the subscription has expired" }),
  banned: () => ({ tone: "poor", title: "Login works, but the account is banned" }),
  disabled: () => ({ tone: "poor", title: "Login works, but the account is disabled" }),
  other: (status) => ({ tone: "fair", title: `Login works, account status: ${status || "unknown"}` }),
}

export function verdictFor(result: CheckResult): Verdict {
  switch (result.status) {
    case "valid":
      return accountVerdicts[accountState(result.userInfo ?? { auth: 1 })](result.userInfo?.status)
    case "invalid_credentials":
      return { tone: "fair", title: "Wrong username or password", detail: result.errorMessage }
    case "unreachable":
      return { tone: "poor", title: "Server unreachable", detail: result.errorMessage }
    case "bad_response":
      return { tone: "fair", title: "Server online, unexpected answer", detail: result.errorMessage }
    case "rate_limited":
      return { tone: "neutral", title: "Slow down", detail: result.errorMessage }
    default:
      return { tone: "poor", title: "Check failed", detail: result.errorMessage }
  }
}

function VerdictIcon({ tone }: { tone: Tone }) {
  const cls = cn("size-5 shrink-0", toneIcon[tone])
  if (tone === "good") return <CircleCheck className={cls} />
  if (tone === "neutral") return <Clock className={cls} />
  if (tone === "fair") return <TriangleAlert className={cls} />
  return <CircleX className={cls} />
}

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-border px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  )
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-6 gap-y-1.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function expiryText(exp: string | number | null | undefined) {
  const left = daysLeft(exp)
  if (left === null) return "No expiry"
  const when = left < 0 ? `${-left} days ago` : left === 0 ? "today" : `in ${left} days`
  return (
    <span>
      {formatExpDate(exp)}{" "}
      <span className={cn(left < 0 || left <= 7 ? "text-signal-poor" : left <= 30 ? "text-signal-fair" : "text-muted-foreground")}>
        ({when})
      </span>
    </span>
  )
}

function CatalogFigure({ label, c }: { label: string; c: CatalogCount }) {
  return (
    <div className="flex flex-col">
      <span className="font-mono text-2xl tabular">{c.items === null ? "—" : c.items.toLocaleString()}</span>
      <span className="text-xs text-muted-foreground">
        {label}
        {c.categories !== null && `, ${c.categories} categories`}
      </span>
      {c.error && <span className="text-xs text-signal-poor">Failed: {c.error}</span>}
    </div>
  )
}

function CatalogSection({ credentials }: { credentials: XtreamCredentials }) {
  const [catalog, setCatalog] = useState<CatalogInfo | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setCatalog(await fetchCatalog(credentials))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to count the catalog.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Section title="Catalog">
      {catalog ? (
        <div className="flex flex-wrap gap-x-10 gap-y-3">
          <CatalogFigure label="Live channels" c={catalog.live} />
          <CatalogFigure label="Movies" c={catalog.vod} />
          <CatalogFigure label="Series" c={catalog.series} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={load} disabled={loading}>
            {loading && <LoaderCircle className="animate-spin" />}
            {loading ? "Counting… large catalogs take up to a minute" : "Count channels, movies and series"}
          </Button>
          {error && <span className="text-xs text-signal-poor">{error}</span>}
        </div>
      )}
    </Section>
  )
}

function LinkRow({ label, url }: { label: string; url: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-1.5 font-mono text-xs" title={url}>
          {url}
        </code>
        <CopyButton value={url} />
      </div>
    </div>
  )
}

export function ResultView({
  result,
  credentials,
  latency,
  measuring,
  onMeasure,
}: {
  result: CheckResult
  credentials: XtreamCredentials
  latency?: LatencyResult
  measuring: boolean
  onMeasure: () => void
}) {
  const verdict = verdictFor(result)
  const serverUrl = result.serverUrl ?? credentials.serverUrl
  const creds = { ...credentials, serverUrl }
  const ui = result.userInfo
  const answered = ["valid", "invalid_credentials", "bad_response"].includes(result.status)
  const geo = result.geoInfo

  const accountRows: [string, React.ReactNode][] = []
  if (ui) {
    accountRows.push(["Expires", expiryText(ui.exp_date)])
    if (ui.max_connections !== undefined)
      accountRows.push([
        "Connections",
        <span key="c" className="tabular">
          {ui.active_cons ?? 0} in use of {ui.max_connections}
        </span>,
      ])
    if (ui.is_trial !== undefined) accountRows.push(["Trial", String(ui.is_trial) === "1" ? "Yes" : "No"])
    if (ui.allowed_output_formats?.length) accountRows.push(["Formats", ui.allowed_output_formats.join(", ")])
    if (expTimestamp(ui.created_at) !== null) accountRows.push(["Created", formatExpDate(ui.created_at)])
    if (result.serverInfo?.timezone) accountRows.push(["Server time zone", result.serverInfo.timezone])
  }

  const serverRows: [string, React.ReactNode][] = []
  if (result.resolvedIp) serverRows.push(["IP", <span key="ip" className="font-mono">{result.resolvedIp}</span>])
  if (geo && (geo.city || geo.country))
    serverRows.push(["Location", `${flagEmoji(geo.countryCode)} ${[geo.city, geo.country].filter(Boolean).join(", ")}`.trim()])
  if (geo && (geo.isp || geo.org))
    serverRows.push(["Hosting", [...new Set([geo.isp, geo.org].filter(Boolean))].join(", ")])
  if (geo?.as) serverRows.push(["Network", geo.as])
  if (result.serverResponseMs !== undefined)
    serverRows.push([
      "Answer time",
      <span key="rt">
        <span className="font-mono tabular">{result.serverResponseMs} ms</span>{" "}
        <span className="text-muted-foreground">from the checker&apos;s datacenter, not from you</span>
      </span>,
    ])

  return (
    <article className="overflow-hidden rounded-xl bg-card ring-1 ring-border" aria-live="polite">
      <header className={cn("flex items-start gap-3 border-l-4 px-5 py-4", toneRule[verdict.tone])}>
        <VerdictIcon tone={verdict.tone} />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-base font-semibold leading-tight">{verdict.title}</h2>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {credentials.username} @ {serverUrl}
          </p>
          {verdict.detail && result.status !== "valid" && (
            <p className="text-sm text-muted-foreground">
              {verdict.detail}
              {result.errorCode && <span className="ml-2 font-mono text-xs opacity-70">{result.errorCode}</span>}
            </p>
          )}
        </div>
      </header>

      {accountRows.length > 0 && (
        <Section title="Subscription">
          <Facts rows={accountRows} />
        </Section>
      )}

      {answered && (
        <Section title="Your latency to this server">
          <LatencyMeter serverUrl={serverUrl} result={latency} measuring={measuring} onMeasure={onMeasure} />
        </Section>
      )}

      {serverRows.length > 0 && (
        <Section title="Server">
          <Facts rows={serverRows} />
        </Section>
      )}

      {result.status === "valid" && (
        <>
          <CatalogSection key={`${serverUrl}|${credentials.username}`} credentials={creds} />
          <Section title="Links">
            <LinkRow label="M3U playlist" url={buildM3uUrl(creds)} />
            <LinkRow label="EPG (XMLTV)" url={buildXmltvUrl(creds)} />
          </Section>
        </>
      )}
    </article>
  )
}
