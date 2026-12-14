import dns from "node:dns"
import net from "node:net"
import type { ErrorCode, GeoInfo } from "@/lib/types"

const USER_AGENT = "xtream-checker"

export async function resolveHost(hostname: string, timeoutMs = 3000): Promise<string | undefined> {
  const bare = hostname.replace(/^\[|\]$/g, "")
  if (net.isIP(bare)) return bare
  try {
    const lookup = dns.promises.lookup(bare, { family: 0, all: true })
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs))
    const addresses = await Promise.race([lookup, timeout])
    return (addresses.find((a) => a.family === 4) ?? addresses[0])?.address
  } catch {
    return undefined
  }
}

// ip-api.com free tier: HTTP only, 45 single / 15 batch requests per minute per source IP.
// A small cache avoids burning that quota on the same servers.
const GEO_FIELDS = "status,country,countryCode,city,isp,org,as,query"
const GEO_TTL_MS = 60 * 60 * 1000
const geoCache = new Map<string, { at: number; geo: GeoInfo }>()

interface IpApiAnswer {
  status: "success" | "fail"
  query: string
  country?: string
  countryCode?: string
  city?: string
  isp?: string
  org?: string
  as?: string
}

function toGeo(d: IpApiAnswer): GeoInfo | undefined {
  if (d.status !== "success") return undefined
  return { ip: d.query, country: d.country, countryCode: d.countryCode, city: d.city, isp: d.isp, org: d.org, as: d.as }
}

function cached(ip: string): GeoInfo | undefined {
  const hit = geoCache.get(ip)
  if (hit && Date.now() - hit.at < GEO_TTL_MS) return hit.geo
  return undefined
}

function remember(geo: GeoInfo) {
  if (geoCache.size > 1000) geoCache.clear()
  geoCache.set(geo.ip, { at: Date.now(), geo })
}

/** Geolocates several IPs with one ip-api batch call. Never throws. */
export async function geolocate(ips: string[], timeoutMs = 3000): Promise<Map<string, GeoInfo>> {
  const out = new Map<string, GeoInfo>()
  const missing: string[] = []
  for (const ip of new Set(ips)) {
    const hit = cached(ip)
    if (hit) out.set(ip, hit)
    else missing.push(ip)
  }
  if (missing.length === 0) return out

  try {
    const signal = AbortSignal.timeout(timeoutMs)
    let answers: IpApiAnswer[]
    if (missing.length === 1) {
      const res = await fetch(`http://ip-api.com/json/${missing[0]}?fields=${GEO_FIELDS}`, { signal })
      answers = [await res.json()]
    } else {
      const res = await fetch(`http://ip-api.com/batch?fields=${GEO_FIELDS}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(missing.slice(0, 100)),
        signal,
      })
      answers = await res.json()
    }
    for (const a of answers) {
      const geo = toGeo(a)
      if (geo) {
        remember(geo)
        out.set(geo.ip, geo)
      }
    }
  } catch {
    // Geolocation is a bonus: ignore failures.
  }
  return out
}

export interface FetchedText {
  status: number
  text: string
  ms: number
}

export class NetworkError extends Error {
  constructor(public code: ErrorCode, message: string) {
    super(message)
  }
}

/** GET with timeout and a size cap. Throws NetworkError when the server can't be reached. */
export async function fetchText(url: string, timeoutMs: number, maxBytes = 1024 * 1024): Promise<FetchedText> {
  const t0 = performance.now()
  let res: Response
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": USER_AGENT },
      cache: "no-store",
      redirect: "follow",
    })
  } catch (err) {
    throw toNetworkError(err, timeoutMs)
  }
  const ms = Math.round(performance.now() - t0)

  const reader = res.body?.getReader()
  if (!reader) return { status: res.status, text: "", ms }
  const decoder = new TextDecoder()
  let text = ""
  let bytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      text += decoder.decode(value, { stream: true })
      if (bytes > maxBytes) {
        await reader.cancel()
        break
      }
    }
  } catch (err) {
    throw toNetworkError(err, timeoutMs)
  }
  return { status: res.status, text, ms }
}

export function toNetworkError(err: unknown, timeoutMs: number): NetworkError {
  const e = err as { name?: string; message?: string; cause?: { code?: string; message?: string } }
  if (e?.name === "TimeoutError" || e?.name === "AbortError") {
    return new NetworkError("ERR_TIMEOUT", `No answer within ${Math.round(timeoutMs / 1000)} s.`)
  }
  const code = e?.cause?.code ?? ""
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return new NetworkError("ERR_DNS", "The domain name does not resolve (DNS).")
  }
  if (code === "ECONNREFUSED") {
    return new NetworkError("ERR_REFUSED", "The server refused the connection on this port.")
  }
  if (code === "UND_ERR_CONNECT_TIMEOUT" || code === "ETIMEDOUT") {
    return new NetworkError("ERR_TIMEOUT", "The connection timed out.")
  }
  const detail = e?.cause?.message ?? e?.message ?? "unknown error"
  return new NetworkError("ERR_NETWORK", `Network error: ${detail}${code ? ` (${code})` : ""}.`)
}
