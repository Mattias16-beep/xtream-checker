import { expTimestamp, type LatencyTone } from "./xtream"

export function formatExpDate(exp: string | number | null | undefined): string {
  const ts = expTimestamp(exp)
  if (ts === null) return "No expiry"
  return new Date(ts * 1000).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diff = now - timestamp
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days === 1) return "yesterday"
  return `${days} days ago`
}

export function flagEmoji(countryCode?: string): string {
  if (!countryCode || !/^[a-z]{2}$/i.test(countryCode)) return ""
  return countryCode
    .toUpperCase()
    .replace(/./g, (c) => String.fromCodePoint(0x1f1e6 - 65 + c.charCodeAt(0)))
}

export const toneText: Record<LatencyTone, string> = {
  good: "text-signal-good",
  fair: "text-signal-fair",
  poor: "text-signal-poor",
}

export const toneBg: Record<LatencyTone, string> = {
  good: "bg-signal-good",
  fair: "bg-signal-fair",
  poor: "bg-signal-poor",
}

export function hostOf(serverUrl: string): string {
  try {
    return new URL(serverUrl).host
  } catch {
    return serverUrl
  }
}
