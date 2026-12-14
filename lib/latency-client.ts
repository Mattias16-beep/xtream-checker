import type { LatencyResult } from "./types"
import { computeLatencyStats, isMixedContentBlocked } from "./xtream"

interface Options {
  samples?: number
  timeoutMs?: number
}

async function timedHead(url: string, timeoutMs: number): Promise<number | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const t0 = performance.now()
  try {
    // no-cors: the response is opaque, but the request completes and we can time it.
    await fetch(url, { method: "HEAD", mode: "no-cors", cache: "no-store", signal: controller.signal })
    return performance.now() - t0
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Round-trip from this browser to the server.
 * One warm-up request opens the connection (DNS + TCP + TLS), then each sample
 * reuses it, so the samples are close to network RTT + the server's answer time.
 */
export async function measureLatency(serverUrl: string, opts: Options = {}): Promise<LatencyResult> {
  const samples = opts.samples ?? 6
  const timeoutMs = opts.timeoutMs ?? 4000
  const target = `${serverUrl.replace(/\/+$/, "")}/`

  if (isMixedContentBlocked(window.location.protocol, target)) {
    return { kind: "blocked", reason: "mixed_content" }
  }

  const warm = await timedHead(target, timeoutMs)
  if (warm === null) return { kind: "failed" }

  const values: number[] = []
  for (let i = 0; i < samples; i++) {
    const ms = await timedHead(target, timeoutMs)
    if (ms !== null) values.push(ms)
  }
  const stats = computeLatencyStats(values, samples)
  return stats ? { kind: "ok", stats } : { kind: "failed" }
}

export function cliCommand(serverUrl: string): string {
  return `npm run latency -- ${serverUrl}`
}
