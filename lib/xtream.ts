// Pure helpers shared by the browser and the API routes.
// Keep this file free of runtime imports so `node --test` can load it directly.
import type {
  CheckStatus,
  ErrorCode,
  LatencyStats,
  XtreamCredentials,
  XtreamServerInfo,
  XtreamUserInfo,
} from "./types"

/** "domain.com:8080", "http://domain.com:8080/", "http://domain.com:8080/get.php?…" → "http://domain.com:8080" */
export function normalizeServerUrl(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  if (!url.hostname) return null
  return `${url.protocol}//${url.host}`
}

export function buildPlayerApiUrl(
  serverUrl: string,
  username: string,
  password: string,
  params: Record<string, string> = {}
): string {
  const url = new URL("/player_api.php", serverUrl)
  url.searchParams.set("username", username)
  url.searchParams.set("password", password)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return url.toString()
}

export type PlaylistType = "m3u_plus" | "m3u"
export type PlaylistOutput = "ts" | "m3u8"

export function buildM3uUrl(
  { serverUrl, username, password }: XtreamCredentials,
  type: PlaylistType = "m3u_plus",
  output: PlaylistOutput = "ts"
): string {
  const url = new URL("/get.php", serverUrl)
  url.searchParams.set("username", username)
  url.searchParams.set("password", password)
  url.searchParams.set("type", type)
  url.searchParams.set("output", output)
  return url.toString()
}

export function buildXmltvUrl({ serverUrl, username, password }: XtreamCredentials): string {
  const url = new URL("/xmltv.php", serverUrl)
  url.searchParams.set("username", username)
  url.searchParams.set("password", password)
  return url.toString()
}

/**
 * Extracts credentials from a full Xtream link. Supported shapes:
 *  - http://host:port/get.php?username=U&password=P&type=m3u_plus
 *  - http://host:port/player_api.php?username=U&password=P
 *  - http://host:port/live/U/P/123.ts (also movie/, series/)
 */
export function parseXtreamUrl(input: string): XtreamCredentials | null {
  const raw = input.trim()
  if (!raw) return null
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  const serverUrl = `${url.protocol}//${url.host}`

  const username = url.searchParams.get("username")
  const password = url.searchParams.get("password")
  if (username && password) return { serverUrl, username, password }

  const parts = url.pathname.split("/").filter(Boolean).map(safeDecode)
  if (parts.length >= 4 && ["live", "movie", "series"].includes(parts[0])) {
    return { serverUrl, username: parts[1], password: parts[2] }
  }
  return null
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export interface Classification {
  status: CheckStatus
  errorCode?: ErrorCode
  errorMessage?: string
  userInfo?: XtreamUserInfo
  serverInfo?: XtreamServerInfo
}

/** Decides what a player_api.php answer means, from its HTTP status and raw body. */
export function classifyPlayerApiResponse(httpStatus: number, body: string): Classification {
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    data = undefined
  }

  const userInfo =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as { user_info?: unknown }).user_info
      : undefined

  if (userInfo && typeof userInfo === "object" && !Array.isArray(userInfo)) {
    const ui = userInfo as XtreamUserInfo
    const serverInfo = (data as { server_info?: XtreamServerInfo }).server_info
    if (Number(ui.auth) === 1) {
      return { status: "valid", userInfo: stripPassword(ui), serverInfo }
    }
    return {
      status: "invalid_credentials",
      errorCode: "ERR_AUTH",
      errorMessage: "The server rejected this username and password.",
    }
  }

  if (httpStatus === 401) {
    return {
      status: "invalid_credentials",
      errorCode: "ERR_AUTH",
      errorMessage: "The server answered HTTP 401 (unauthorized).",
    }
  }

  if (httpStatus === 403) {
    return {
      status: "bad_response",
      errorCode: "ERR_HTTP",
      errorMessage:
        "The server answered HTTP 403. Either the credentials are wrong, or the panel blocks requests coming from the checker's datacenter IP.",
    }
  }

  if (httpStatus >= 400) {
    return {
      status: "bad_response",
      errorCode: "ERR_HTTP",
      errorMessage: `The server is online but answered HTTP ${httpStatus}.`,
    }
  }

  const snippet = textSnippet(body)
  return {
    status: "bad_response",
    errorCode: "ERR_NOT_XTREAM",
    errorMessage: snippet
      ? `The server is online but did not answer like an Xtream panel: "${snippet}"`
      : "The server is online but returned an empty answer.",
  }
}

function textSnippet(body: string, max = 140): string {
  const text = body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
  return text.length > max ? `${text.slice(0, max)}…` : text
}

export function stripPassword(userInfo: XtreamUserInfo): XtreamUserInfo {
  const copy = { ...userInfo } as XtreamUserInfo & { password?: unknown }
  delete copy.password
  return copy
}

/** Unix timestamp in seconds, or null when the account has no expiry. */
export function expTimestamp(exp: string | number | null | undefined): number | null {
  if (exp === null || exp === undefined || exp === "" || exp === "null") return null
  const n = typeof exp === "number" ? exp : parseInt(exp, 10)
  if (!Number.isFinite(n) || n <= 0) return null
  return n
}

export function daysLeft(exp: string | number | null | undefined, now = Date.now()): number | null {
  const ts = expTimestamp(exp)
  if (ts === null) return null
  return Math.ceil((ts * 1000 - now) / 86_400_000)
}

export type AccountState = "active" | "expired" | "banned" | "disabled" | "other"

export function accountState(userInfo: XtreamUserInfo, now = Date.now()): AccountState {
  const status = String(userInfo.status ?? "").toLowerCase()
  if (status === "banned") return "banned"
  if (status === "disabled") return "disabled"
  if (status === "expired") return "expired"
  const left = daysLeft(userInfo.exp_date, now)
  if (left !== null && left < 0) return "expired"
  if (status === "active") return "active"
  return "other"
}

export function computeLatencyStats(samples: number[], attempts: number): LatencyStats | null {
  if (samples.length === 0) return null
  const sorted = [...samples].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  let jitter = 0
  for (let i = 1; i < samples.length; i++) jitter += Math.abs(samples[i] - samples[i - 1])
  jitter = samples.length > 1 ? jitter / (samples.length - 1) : 0
  return {
    samples,
    attempts,
    median: Math.round(median),
    min: Math.round(sorted[0]),
    max: Math.round(sorted[sorted.length - 1]),
    jitter: Math.round(jitter),
    loss: attempts > 0 ? (attempts - samples.length) / attempts : 0,
  }
}

export type LatencyTone = "good" | "fair" | "poor"

export function latencyTone(ms: number): LatencyTone {
  if (ms < 100) return "good"
  if (ms <= 300) return "fair"
  return "poor"
}

/**
 * Browsers refuse fetch() from an https page to an http URL (mixed content),
 * except for loopback hosts which count as trustworthy.
 */
export function isMixedContentBlocked(pageProtocol: string, targetUrl: string): boolean {
  if (pageProtocol !== "https:") return false
  try {
    const u = new URL(targetUrl)
    if (u.protocol !== "http:") return false
    return !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
  } catch {
    return false
  }
}

/**
 * Counts the elements of a top-level JSON array fed in chunks, without
 * building the parsed value. Used to count catalogs that can weigh tens of MB.
 */
export class JsonArrayCounter {
  private depth = 0
  private inString = false
  private escaped = false
  private sawValueAtDepth1 = false
  count = 0
  isArray: boolean | null = null

  feed(chunk: string): void {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i]
      if (this.inString) {
        if (this.escaped) this.escaped = false
        else if (c === "\\") this.escaped = true
        else if (c === '"') this.inString = false
        continue
      }
      if (c === " " || c === "\n" || c === "\r" || c === "\t") continue

      if (this.depth === 0) {
        if (this.isArray === null) this.isArray = c === "["
        if (c === "[" || c === "{") this.depth = 1
        continue
      }

      if (this.depth === 1 && this.isArray && c !== "]" && c !== ",") {
        if (!this.sawValueAtDepth1) {
          this.count++
          this.sawValueAtDepth1 = true
        }
      }
      if (c === ",") {
        if (this.depth === 1) this.sawValueAtDepth1 = false
      } else if (c === '"') {
        this.inString = true
      } else if (c === "[" || c === "{") {
        this.depth++
      } else if (c === "]" || c === "}") {
        this.depth--
      }
    }
  }
}
