"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CheckForm, type FormMode } from "@/components/check-form"
import { ResultView } from "@/components/result-view"
import { BulkResults } from "@/components/bulk-results"
import { HistoryList } from "@/components/history-list"
import { LatencyTab } from "@/components/latency-tab"
import { LinksTab } from "@/components/links-tab"
import type {
  BulkItem,
  CheckResult,
  HistoryEntry,
  HistoryEntryBulk,
  HistoryEntrySingle,
  LatencyResult,
  XtreamCredentials,
} from "@/lib/types"
import { normalizeServerUrl } from "@/lib/xtream"
import { checkCredentials } from "@/lib/api-client"
import { measureLatency } from "@/lib/latency-client"
import { useLocalStorage } from "@/lib/use-local-storage"

const HISTORY_KEY = "xc-history-v2"
const LEGACY_HISTORY_KEY = "xc-history"
const MAX_HISTORY = 30
const BULK_CONCURRENCY = 4
const EMPTY_CREDS: XtreamCredentials = { serverUrl: "", username: "", password: "" }
const RECORDED = new Set(["valid", "invalid_credentials", "unreachable", "bad_response"])

type View =
  | { kind: "single"; credentials: XtreamCredentials; result?: CheckResult; latency?: LatencyResult; measuring: boolean }
  | { kind: "bulk"; items: BulkItem[]; username: string; password: string; running: boolean }
  | null

/** History saved by the previous version stored the full user_info, password included. Convert and drop it. */
function migrateLegacyHistory(): HistoryEntry[] | null {
  const raw = localStorage.getItem(LEGACY_HISTORY_KEY)
  if (raw === null) return null
  localStorage.removeItem(LEGACY_HISTORY_KEY)
  try {
    const old = JSON.parse(raw) as Array<Record<string, unknown>>
    return old.flatMap((e): HistoryEntry[] => {
      if (e.type === "bulk") return []
      const ui = (e.userInfo ?? {}) as Record<string, unknown>
      const geo = (e.geoInfo ?? {}) as Record<string, unknown>
      return [
        {
          id: String(e.id ?? crypto.randomUUID()),
          type: "single",
          serverUrl: `http://${e.host}`,
          username: String(e.username ?? ""),
          status: (e.status as HistoryEntrySingle["status"]) ?? "error",
          timestamp: Number(e.timestamp ?? Date.now()),
          expDate: ui.exp_date as string | undefined,
          accountStatus: ui.status as string | undefined,
          countryCode: geo.countryCode as string | undefined,
        },
      ]
    })
  } catch {
    return []
  }
}

export default function HomePage() {
  const [storedCreds, setCreds] = useLocalStorage<Partial<XtreamCredentials>>("xc-credentials", EMPTY_CREDS)
  const creds = useMemo<XtreamCredentials>(() => ({ ...EMPTY_CREDS, ...storedCreds }), [storedCreds])
  const [history, setHistory] = useLocalStorage<HistoryEntry[]>(HISTORY_KEY, [])
  const [tab, setTab] = useState("check")
  const [mode, setMode] = useState<FormMode>("single")
  const [bulkText, setBulkText] = useState("")
  const [view, setView] = useState<View>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const runId = useRef(0)

  useEffect(() => {
    const migrated = migrateLegacyHistory()
    if (migrated?.length) setHistory((prev) => [...prev, ...migrated].slice(0, MAX_HISTORY))
  }, [setHistory])

  const pushHistory = useCallback(
    (entry: HistoryEntry) => setHistory((prev) => [entry, ...prev].slice(0, MAX_HISTORY)),
    [setHistory]
  )

  const runSingle = useCallback(
    async (c: XtreamCredentials) => {
      const id = ++runId.current
      const serverUrl = normalizeServerUrl(c.serverUrl) ?? c.serverUrl
      const credentials = { serverUrl, username: c.username.trim(), password: c.password.trim() }
      setNotice(null)
      setView({ kind: "single", credentials, measuring: false })

      const result = await checkCredentials(credentials)
      if (id !== runId.current) return
      const answered = ["valid", "invalid_credentials", "bad_response"].includes(result.status)
      setView({ kind: "single", credentials, result, measuring: answered })

      const entry: HistoryEntrySingle = {
        id: crypto.randomUUID(),
        type: "single",
        serverUrl: result.serverUrl ?? serverUrl,
        username: credentials.username,
        status: result.status,
        timestamp: Date.now(),
        expDate: result.userInfo?.exp_date,
        accountStatus: result.userInfo?.status,
        maxConnections: result.userInfo?.max_connections,
        countryCode: result.geoInfo?.countryCode,
      }
      if (RECORDED.has(result.status)) pushHistory(entry)
      if (!answered) return

      const latency = await measureLatency(result.serverUrl ?? serverUrl)
      if (id !== runId.current) return
      setView((v) => (v?.kind === "single" ? { ...v, latency, measuring: false } : v))
      if (latency.kind === "ok" && RECORDED.has(result.status)) {
        setHistory((prev) => prev.map((h) => (h.id === entry.id ? { ...h, latencyMs: latency.stats.median } : h)))
      }
    },
    [pushHistory, setHistory]
  )

  const remeasure = useCallback(async () => {
    if (view?.kind !== "single") return
    const id = runId.current
    const url = view.result?.serverUrl ?? view.credentials.serverUrl
    setView((v) => (v?.kind === "single" ? { ...v, measuring: true } : v))
    const latency = await measureLatency(url)
    if (id !== runId.current) return
    setView((v) => (v?.kind === "single" ? { ...v, latency, measuring: false } : v))
  }, [view])

  const runBulk = useCallback(
    async (urls: string[], username: string, password: string) => {
      const id = ++runId.current
      setNotice(null)
      let items: BulkItem[] = urls.map((serverUrl) => ({ id: crypto.randomUUID(), serverUrl, state: "pending" }))
      const update = (i: number, patch: Partial<BulkItem>) => {
        items = items.map((it, j) => (j === i ? { ...it, ...patch } : it))
        if (id === runId.current) setView({ kind: "bulk", items, username, password, running: true })
      }
      setView({ kind: "bulk", items, username, password, running: true })

      // 1) Checks, a few at a time (waits and retries if the API rate limit kicks in).
      let next = 0
      await Promise.all(
        Array.from({ length: Math.min(BULK_CONCURRENCY, urls.length) }, async () => {
          while (next < urls.length && id === runId.current) {
            const i = next++
            update(i, { state: "checking" })
            const result = await checkCredentials({ serverUrl: urls[i], username, password }, { waitOnLimit: true })
            update(i, { state: "done", result })
          }
        })
      )

      // 2) Latency, one server at a time, so measurements don't disturb each other.
      for (let i = 0; i < items.length && id === runId.current; i++) {
        const r = items[i].result
        if (!r || !["valid", "invalid_credentials", "bad_response"].includes(r.status)) continue
        update(i, { state: "measuring" })
        const latency = await measureLatency(r.serverUrl ?? items[i].serverUrl, { samples: 3 })
        update(i, { state: "done", latency })
      }
      if (id !== runId.current) return
      setView({ kind: "bulk", items, username, password, running: false })

      const count = (s: string) => items.filter((i) => i.result?.status === s).length
      const valid = count("valid")
      const invalid = count("invalid_credentials")
      const unreachable = count("unreachable")
      const entry: HistoryEntryBulk = {
        id: crypto.randomUUID(),
        type: "bulk",
        username,
        serverUrls: urls,
        count: urls.length,
        valid,
        invalid,
        unreachable,
        other: urls.length - valid - invalid - unreachable,
        timestamp: Date.now(),
      }
      pushHistory(entry)
    },
    [pushHistory]
  )

  const openFromBulk = useCallback(
    (serverUrl: string) => {
      if (view?.kind !== "bulk") return
      const c = { serverUrl, username: view.username, password: view.password }
      setCreds(c)
      setMode("single")
      window.scrollTo({ top: 0, behavior: "smooth" })
      void runSingle(c)
    },
    [view, setCreds, runSingle]
  )

  const rerun = useCallback(
    (entry: HistoryEntry) => {
      setTab("check")
      window.scrollTo({ top: 0, behavior: "smooth" })
      const samePassword = entry.username === creds.username && creds.password !== ""
      if (entry.type === "single") {
        setMode("single")
        if (samePassword) {
          setCreds({ ...creds, serverUrl: entry.serverUrl })
          void runSingle({ ...creds, serverUrl: entry.serverUrl })
        } else {
          setCreds({ serverUrl: entry.serverUrl, username: entry.username, password: "" })
          setView(null)
          setNotice(`Enter the password for ${entry.username}, then check again.`)
        }
      } else {
        setMode("bulk")
        setBulkText(entry.serverUrls.join("\n"))
        if (samePassword) void runBulk(entry.serverUrls, creds.username, creds.password)
        else {
          setCreds({ ...creds, username: entry.username, password: "" })
          setView(null)
          setNotice(`Enter the password for ${entry.username}, then check again.`)
        }
      }
    },
    [creds, setCreds, runSingle, runBulk]
  )

  const busy =
    (view?.kind === "single" && !view.result) || (view?.kind === "bulk" && view.running)

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 pt-10 pb-16 sm:pt-14">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Xtream Checker</h1>
        <p className="max-w-prose text-muted-foreground">
          Check that an Xtream account works, and how fast its server answers you.
        </p>
      </header>

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="check" className="px-4">Check</TabsTrigger>
          <TabsTrigger value="latency" className="px-4">Latency</TabsTrigger>
          <TabsTrigger value="links" className="px-4">Links</TabsTrigger>
        </TabsList>

        <TabsContent value="check" className="mt-6 flex flex-col gap-8">
          <CheckForm
            mode={mode}
            onModeChange={setMode}
            creds={creds}
            onCredsChange={setCreds}
            bulkText={bulkText}
            onBulkTextChange={setBulkText}
            onCheck={() => runSingle(creds)}
            onBulkCheck={(urls) => runBulk(urls, creds.username.trim(), creds.password.trim())}
            busy={Boolean(busy)}
          />

          {notice && <p className="text-sm text-signal-fair">{notice}</p>}

          {view?.kind === "single" && view.result && (
            <ResultView
              result={view.result}
              credentials={view.credentials}
              latency={view.latency}
              measuring={view.measuring}
              onMeasure={remeasure}
            />
          )}

          {view?.kind === "bulk" && (
            <BulkResults
              items={view.items}
              username={view.username}
              password={view.password}
              running={view.running}
              onOpen={openFromBulk}
            />
          )}

          <HistoryList entries={history} onRun={rerun} onClear={() => setHistory([])} disabled={Boolean(busy)} />
        </TabsContent>

        <TabsContent value="latency" className="mt-6">
          <LatencyTab />
        </TabsContent>

        <TabsContent value="links" className="mt-6">
          <LinksTab creds={creds} onCredsChange={setCreds} />
        </TabsContent>
      </Tabs>

      <footer className="text-xs text-muted-foreground">
        Username and password stay in this browser (localStorage). The checker server only relays the request to your
        IPTV server.
      </footer>
    </main>
  )
}
