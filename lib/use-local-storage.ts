"use client"

import { useCallback, useMemo, useSyncExternalStore } from "react"

const EVENT = "xc-local-storage"

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener(EVENT, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(EVENT, onChange)
  }
}

/** JSON value kept in localStorage, shared by every component using the same key. */
export function useLocalStorage<T>(key: string, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(key),
    () => null
  )

  const value = useMemo<T>(() => {
    if (raw === null) return fallback
    try {
      return JSON.parse(raw) as T
    } catch {
      return fallback
    }
    // fallback is expected to be a constant
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw])

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      let prev: T = fallback
      try {
        const current = window.localStorage.getItem(key)
        if (current !== null) prev = JSON.parse(current)
      } catch {}
      const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next
      window.localStorage.setItem(key, JSON.stringify(resolved))
      window.dispatchEvent(new Event(EVENT))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  )

  return [value, setValue]
}
