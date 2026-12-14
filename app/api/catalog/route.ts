import { NextRequest, NextResponse } from "next/server"
import type { CatalogCount, CatalogInfo } from "@/lib/types"
import { JsonArrayCounter, buildPlayerApiUrl, normalizeServerUrl } from "@/lib/xtream"
import { fetchText, toNetworkError } from "@/lib/server/net"

export const maxDuration = 60

const STREAMS_TIMEOUT_MS = 45_000
const CATEGORIES_TIMEOUT_MS = 15_000

/** Streams the (possibly huge) JSON array and only counts its elements. */
async function countItems(url: string): Promise<number> {
  let res: Response
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(STREAMS_TIMEOUT_MS), cache: "no-store" })
  } catch (err) {
    throw toNetworkError(err, STREAMS_TIMEOUT_MS)
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const reader = res.body?.getReader()
  if (!reader) return 0
  const decoder = new TextDecoder()
  const counter = new JsonArrayCounter()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      counter.feed(decoder.decode(value, { stream: true }))
    }
  } catch (err) {
    throw toNetworkError(err, STREAMS_TIMEOUT_MS)
  }
  if (counter.isArray === false) throw new Error("not a list")
  return counter.count
}

async function countCategories(url: string): Promise<number> {
  const { status, text } = await fetchText(url, CATEGORIES_TIMEOUT_MS, 5 * 1024 * 1024)
  if (status >= 400) throw new Error(`HTTP ${status}`)
  const data = JSON.parse(text)
  if (!Array.isArray(data)) throw new Error("not a list")
  return data.length
}

async function countSection(
  serverUrl: string,
  username: string,
  password: string,
  streamsAction: string,
  categoriesAction: string
): Promise<CatalogCount> {
  const [items, categories] = await Promise.allSettled([
    countItems(buildPlayerApiUrl(serverUrl, username, password, { action: streamsAction })),
    countCategories(buildPlayerApiUrl(serverUrl, username, password, { action: categoriesAction })),
  ])
  const error =
    items.status === "rejected" ? (items.reason as Error)?.message ?? "failed" : undefined
  return {
    items: items.status === "fulfilled" ? items.value : null,
    categories: categories.status === "fulfilled" ? categories.value : null,
    error,
  }
}

export async function POST(request: NextRequest) {
  let body: { serverUrl?: unknown; username?: unknown; password?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const username = typeof body.username === "string" ? body.username.trim() : ""
  const password = typeof body.password === "string" ? body.password.trim() : ""
  const serverUrl = typeof body.serverUrl === "string" ? normalizeServerUrl(body.serverUrl) : null
  if (!serverUrl || !username || !password) {
    return NextResponse.json({ error: "A valid server URL, username and password are required." }, { status: 400 })
  }

  const [live, vod, series] = await Promise.all([
    countSection(serverUrl, username, password, "get_live_streams", "get_live_categories"),
    countSection(serverUrl, username, password, "get_vod_streams", "get_vod_categories"),
    countSection(serverUrl, username, password, "get_series", "get_series_categories"),
  ])
  const catalog: CatalogInfo = { live, vod, series }
  return NextResponse.json(catalog)
}
