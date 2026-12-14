"use client"

import { useMemo, useState } from "react"
import { LoaderCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PasswordInput } from "@/components/password-input"
import type { XtreamCredentials } from "@/lib/types"
import { normalizeServerUrl, parseXtreamUrl } from "@/lib/xtream"

export type FormMode = "single" | "bulk" | "paste"

export const MAX_BULK = 100

export function parseBulkList(text: string): string[] {
  const urls = text
    .split(/[\n,;\s]+/)
    .map((l) => normalizeServerUrl(l))
    .filter((u): u is string => u !== null)
  return [...new Set(urls)].slice(0, MAX_BULK)
}

const textareaClass =
  "w-full resize-y rounded-lg border border-input bg-input/30 px-3 py-2 font-mono text-xs placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"

export function CheckForm({
  mode,
  onModeChange,
  creds,
  onCredsChange,
  bulkText,
  onBulkTextChange,
  onCheck,
  onBulkCheck,
  busy,
}: {
  mode: FormMode
  onModeChange: (m: FormMode) => void
  creds: XtreamCredentials
  onCredsChange: (c: XtreamCredentials) => void
  bulkText: string
  onBulkTextChange: (t: string) => void
  onCheck: () => void
  onBulkCheck: (urls: string[]) => void
  busy: boolean
}) {
  const [pasted, setPasted] = useState("")
  const [pasteError, setPasteError] = useState(false)
  const [filledFromLink, setFilledFromLink] = useState(false)

  const bulkUrls = useMemo(() => parseBulkList(bulkText), [bulkText])
  const serverOk = normalizeServerUrl(creds.serverUrl) !== null
  const hasLogin = creds.username.trim() !== "" && creds.password.trim() !== ""

  function set<K extends keyof XtreamCredentials>(key: K, value: string) {
    setFilledFromLink(false)
    onCredsChange({ ...creds, [key]: value })
  }

  function handlePaste(value: string) {
    setPasted(value)
    if (!value.trim()) return setPasteError(false)
    const parsed = parseXtreamUrl(value)
    if (!parsed) return setPasteError(true)
    setPasteError(false)
    setPasted("")
    onCredsChange(parsed)
    setFilledFromLink(true)
    onModeChange("single")
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (mode === "bulk") {
      if (bulkUrls.length && hasLogin) onBulkCheck(bulkUrls)
    } else if (serverOk && hasLogin) {
      onCheck()
    }
  }

  const loginFields = (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="username">Username</Label>
        <Input
          id="username"
          className="h-9"
          value={creds.username}
          onChange={(e) => set("username", e.target.value)}
          autoComplete="username"
          autoCapitalize="off"
          spellCheck={false}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Password</Label>
        <PasswordInput
          id="password"
          className="h-9"
          value={creds.password}
          onChange={(e) => set("password", e.target.value)}
          autoComplete="current-password"
          spellCheck={false}
        />
      </div>
    </div>
  )

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Tabs value={mode} onValueChange={(v) => onModeChange(v as FormMode)}>
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="single" className="px-3">One server</TabsTrigger>
          <TabsTrigger value="bulk" className="px-3">Several servers</TabsTrigger>
          <TabsTrigger value="paste" className="px-3">Paste a link</TabsTrigger>
        </TabsList>
      </Tabs>

      {mode === "paste" && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pasted">Xtream link</Label>
          <Input
            id="pasted"
            className="h-9 font-mono text-xs"
            placeholder="http://domain.com:8080/get.php?username=…&password=…"
            value={pasted}
            onChange={(e) => handlePaste(e.target.value)}
            aria-invalid={pasteError || undefined}
            aria-describedby="pasted-help"
            autoFocus
          />
          <p id="pasted-help" className={pasteError ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {pasteError
              ? "No username and password found in this link."
              : "M3U, player_api or stream links work. The fields are filled in for you."}
          </p>
        </div>
      )}

      {mode === "single" && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="serverUrl">Server</Label>
            <Input
              id="serverUrl"
              className="h-9 font-mono text-sm"
              placeholder="http://domain.com:8080"
              value={creds.serverUrl}
              onChange={(e) => set("serverUrl", e.target.value)}
              inputMode="url"
              autoCapitalize="off"
              spellCheck={false}
            />
            {filledFromLink && <p className="text-xs text-signal-good">Filled in from your link.</p>}
          </div>
          {loginFields}
          <Button type="submit" size="lg" className="h-10 sm:w-fit sm:px-6" disabled={busy || !serverOk || !hasLogin}>
            {busy && <LoaderCircle className="animate-spin" />}
            {busy ? "Checking…" : "Check account"}
          </Button>
        </>
      )}

      {mode === "bulk" && (
        <>
          {loginFields}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bulk">Servers, one per line</Label>
            <textarea
              id="bulk"
              className={`${textareaClass} min-h-32`}
              placeholder={"http://server1.com:8080\nhttp://server2.com:8080\nserver3.com:25461"}
              value={bulkText}
              onChange={(e) => onBulkTextChange(e.target.value)}
              spellCheck={false}
            />
            <p className="text-xs text-muted-foreground">
              The same username and password are tried on each server.{" "}
              {bulkUrls.length > 0 && `${bulkUrls.length} server${bulkUrls.length > 1 ? "s" : ""} recognised.`}
            </p>
          </div>
          <Button
            type="submit"
            size="lg"
            className="h-10 sm:w-fit sm:px-6"
            disabled={busy || bulkUrls.length === 0 || !hasLogin}
          >
            {busy && <LoaderCircle className="animate-spin" />}
            {busy ? "Checking…" : `Check ${bulkUrls.length || ""} server${bulkUrls.length === 1 ? "" : "s"}`}
          </Button>
        </>
      )}
    </form>
  )
}
