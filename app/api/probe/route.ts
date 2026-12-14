import { NextRequest, NextResponse } from "next/server"
import type { ProbeResult } from "@/lib/types"
import { normalizeServerUrl } from "@/lib/xtream"
import { geolocate, resolveHost } from "@/lib/server/net"

export const maxDuration = 20

const MAX_TARGETS = 20

export async function POST(request: NextRequest) {
  let targets: unknown
  try {
    targets = (await request.json()).targets
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  if (!Array.isArray(targets) || targets.length === 0 || targets.length > MAX_TARGETS) {
    return NextResponse.json({ error: `targets must be a list of 1 to ${MAX_TARGETS} entries.` }, { status: 400 })
  }

  const resolved: ProbeResult[] = await Promise.all(
    targets.map(async (input): Promise<ProbeResult> => {
      const text = String(input)
      const serverUrl = normalizeServerUrl(text)
      if (!serverUrl) return { input: text, error: "Not a valid URL, domain or IP." }
      const hostname = new URL(serverUrl).hostname
      const resolvedIp = await resolveHost(hostname)
      if (!resolvedIp) return { input: text, serverUrl, hostname, error: "The domain name does not resolve (DNS)." }
      return { input: text, serverUrl, hostname, resolvedIp }
    })
  )

  const geo = await geolocate(resolved.flatMap((r) => (r.resolvedIp ? [r.resolvedIp] : [])))
  return NextResponse.json(resolved.map((r) => (r.resolvedIp ? { ...r, geoInfo: geo.get(r.resolvedIp) } : r)))
}
