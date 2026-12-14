import type { CatalogInfo, CheckResult, ProbeResult, XtreamCredentials } from "./types"

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Calls /api/check. With waitOnLimit, waits and retries when rate-limited (used by bulk). */
export async function checkCredentials(
  creds: XtreamCredentials,
  { waitOnLimit = false }: { waitOnLimit?: boolean } = {}
): Promise<CheckResult> {
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await postJson("/api/check", creds)
    } catch {
      return { status: "error", errorMessage: "The checker service could not be reached. Check your connection." }
    }
    const data = (await res.json().catch(() => ({}))) as CheckResult
    if (res.status === 429) {
      const retryAfter = data.retryAfter ?? Number(res.headers.get("Retry-After") ?? 10)
      if (waitOnLimit && attempt < 5) {
        await sleep(retryAfter * 1000)
        continue
      }
      return { status: "rate_limited", retryAfter, errorMessage: data.errorMessage }
    }
    if (!data.status) return { status: "error", errorMessage: `The checker service answered HTTP ${res.status}.` }
    return data
  }
}

export async function fetchCatalog(creds: XtreamCredentials): Promise<CatalogInfo> {
  const res = await postJson("/api/catalog", creds)
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? data.errorMessage ?? `HTTP ${res.status}`)
  return data
}

export async function probeTargets(targets: string[]): Promise<ProbeResult[]> {
  const res = await postJson("/api/probe", { targets })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? data.errorMessage ?? `HTTP ${res.status}`)
  return data
}
