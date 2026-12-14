export interface XtreamCredentials {
  serverUrl: string
  username: string
  password: string
}

/** user_info as returned by player_api.php. Panels are inconsistent: most fields may be strings or numbers. */
export interface XtreamUserInfo {
  username?: string
  message?: string
  auth: number | string
  status?: string
  exp_date?: string | number | null
  is_trial?: string | number
  active_cons?: string | number
  created_at?: string | number
  max_connections?: string | number
  allowed_output_formats?: string[]
}

export interface XtreamServerInfo {
  url?: string
  port?: string
  https_port?: string
  server_protocol?: string
  rtmp_port?: string
  timezone?: string
  timestamp_now?: number
  time_now?: string
}

export interface GeoInfo {
  ip: string
  country?: string
  countryCode?: string
  city?: string
  isp?: string
  org?: string
  as?: string
}

export type CheckStatus =
  | "valid"
  | "invalid_credentials"
  | "unreachable"
  | "bad_response"
  | "rate_limited"
  | "error"

export type ErrorCode =
  | "ERR_TIMEOUT"
  | "ERR_DNS"
  | "ERR_REFUSED"
  | "ERR_NETWORK"
  | "ERR_HTTP"
  | "ERR_NOT_XTREAM"
  | "ERR_AUTH"
  | "ERR_INPUT"

export interface CheckResult {
  status: CheckStatus
  /** Normalised server URL actually queried (protocol://host:port). */
  serverUrl?: string
  userInfo?: XtreamUserInfo
  serverInfo?: XtreamServerInfo
  geoInfo?: GeoInfo
  resolvedIp?: string
  /** HTTP status code returned by the IPTV server, when it answered. */
  httpStatus?: number
  /** Time for the checker server (Vercel) to get the player_api answer. Not your latency. */
  serverResponseMs?: number
  errorCode?: ErrorCode
  errorMessage?: string
  retryAfter?: number
}

export interface CatalogCount {
  items: number | null
  categories: number | null
  error?: string
}

export interface CatalogInfo {
  live: CatalogCount
  vod: CatalogCount
  series: CatalogCount
}

export interface LatencyStats {
  /** Successful samples in ms, in measurement order. */
  samples: number[]
  attempts: number
  median: number
  min: number
  max: number
  /** Mean absolute difference between consecutive samples. */
  jitter: number
  /** Share of failed attempts, 0..1 */
  loss: number
}

export type LatencyResult =
  | { kind: "ok"; stats: LatencyStats }
  | { kind: "blocked"; reason: "mixed_content" }
  | { kind: "failed" }

export interface HistoryEntrySingle {
  id: string
  type: "single"
  serverUrl: string
  username: string
  status: CheckStatus
  timestamp: number
  expDate?: string | number | null
  accountStatus?: string
  maxConnections?: string | number
  countryCode?: string
  latencyMs?: number
}

export interface HistoryEntryBulk {
  id: string
  type: "bulk"
  username: string
  serverUrls: string[]
  count: number
  valid: number
  invalid: number
  unreachable: number
  other: number
  timestamp: number
}

export type HistoryEntry = HistoryEntrySingle | HistoryEntryBulk

export interface BulkItem {
  id: string
  serverUrl: string
  state: "pending" | "checking" | "measuring" | "done"
  result?: CheckResult
  latency?: LatencyResult
}

export interface ProbeResult {
  input: string
  serverUrl?: string
  hostname?: string
  resolvedIp?: string
  geoInfo?: GeoInfo
  error?: string
}
