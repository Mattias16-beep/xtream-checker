import { NextRequest, NextResponse } from "next/server"
import type { CheckResult } from "@/lib/types"
import { buildPlayerApiUrl, classifyPlayerApiResponse, normalizeServerUrl } from "@/lib/xtream"
import { NetworkError, fetchText, geolocate, resolveHost } from "@/lib/server/net"

export const maxDuration = 20

const IPTV_TIMEOUT_MS = 10_000

export async function POST(request: NextRequest): Promise<NextResponse<CheckResult>> {
  let body: { serverUrl?: unknown; username?: unknown; password?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(inputError("Invalid JSON body."), { status: 400 })
  }

  const username = typeof body.username === "string" ? body.username.trim() : ""
  const password = typeof body.password === "string" ? body.password.trim() : ""
  const serverUrl = typeof body.serverUrl === "string" ? normalizeServerUrl(body.serverUrl) : null
  if (!serverUrl || !username || !password) {
    return NextResponse.json(inputError("A valid server URL, username and password are required."), { status: 400 })
  }

  const hostname = new URL(serverUrl).hostname
  const networkPromise = (async () => {
    const ip = await resolveHost(hostname)
    const geo = ip ? (await geolocate([ip])).get(ip) : undefined
    return { resolvedIp: ip, geoInfo: geo }
  })()

  let result: CheckResult
  try {
    const answer = await fetchText(buildPlayerApiUrl(serverUrl, username, password), IPTV_TIMEOUT_MS)
    const c = classifyPlayerApiResponse(answer.status, answer.text)
    result = { ...c, serverUrl, httpStatus: answer.status, serverResponseMs: answer.ms }
  } catch (err) {
    const e = err instanceof NetworkError ? err : new NetworkError("ERR_NETWORK", String(err))
    result = { status: "unreachable", serverUrl, errorCode: e.code, errorMessage: e.message }
  }

  const network = await networkPromise
  return NextResponse.json({ ...result, ...network })
}

function inputError(message: string): CheckResult {
  return { status: "error", errorCode: "ERR_INPUT", errorMessage: message }
}
