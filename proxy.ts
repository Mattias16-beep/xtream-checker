import { NextRequest, NextResponse } from "next/server"

// Best-effort rate limit, per IP, on every API route.
// The counter lives in the memory of one server instance: on Vercel several
// instances can run at once and each restarts empty, so this only stops bursts.
const LIMIT = 60
const WINDOW_MS = 60_000

const hits = new Map<string, number[]>()
let lastSweep = 0

function sweep(now: number) {
  if (now - lastSweep < WINDOW_MS) return
  lastSweep = now
  for (const [ip, times] of hits) {
    if (times[times.length - 1] <= now - WINDOW_MS) hits.delete(ip)
  }
}

export function proxy(request: NextRequest) {
  const ip =
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"

  const now = Date.now()
  sweep(now)
  const times = (hits.get(ip) ?? []).filter((t) => t > now - WINDOW_MS)

  if (times.length >= LIMIT) {
    const retryAfter = Math.max(1, Math.ceil((times[0] + WINDOW_MS - now) / 1000))
    return NextResponse.json(
      {
        status: "rate_limited",
        errorMessage: `Too many requests. Try again in ${retryAfter} s.`,
        retryAfter,
      },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    )
  }

  times.push(now)
  hits.set(ip, times)
  return NextResponse.next()
}

export const config = {
  matcher: ["/api/:path*"],
}
