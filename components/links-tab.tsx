"use client"

import { useState } from "react"
import { ExternalLink } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/copy-button"
import { PasswordInput } from "@/components/password-input"
import type { XtreamCredentials } from "@/lib/types"
import {
  buildM3uUrl,
  buildPlayerApiUrl,
  buildXmltvUrl,
  normalizeServerUrl,
  type PlaylistOutput,
  type PlaylistType,
} from "@/lib/xtream"

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex gap-1" role="group" aria-label={label}>
        {options.map((o) => (
          <Button
            key={o.value}
            type="button"
            size="sm"
            variant={value === o.value ? "secondary" : "ghost"}
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </Button>
        ))}
      </div>
    </div>
  )
}

export function LinksTab({
  creds,
  onCredsChange,
}: {
  creds: XtreamCredentials
  onCredsChange: (c: XtreamCredentials) => void
}) {
  const [type, setType] = useState<PlaylistType>("m3u_plus")
  const [output, setOutput] = useState<PlaylistOutput>("ts")

  const serverUrl = normalizeServerUrl(creds.serverUrl)
  const ready = serverUrl && creds.username.trim() && creds.password.trim()
  const c = { serverUrl: serverUrl ?? "", username: creds.username.trim(), password: creds.password.trim() }

  const links = ready
    ? [
        { label: "M3U playlist", url: buildM3uUrl(c, type, output), open: false },
        { label: "EPG guide (XMLTV)", url: buildXmltvUrl(c), open: false },
        { label: "Account info (player_api)", url: buildPlayerApiUrl(c.serverUrl, c.username, c.password), open: true },
      ]
    : []

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-prose text-sm text-muted-foreground">
        Build the links to paste into a player app. The fields are shared with the Check tab.
      </p>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="l-server">Server</Label>
          <Input
            id="l-server"
            className="h-9 font-mono text-sm"
            placeholder="http://domain.com:8080"
            value={creds.serverUrl}
            onChange={(e) => onCredsChange({ ...creds, serverUrl: e.target.value })}
            spellCheck={false}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="l-user">Username</Label>
            <Input
              id="l-user"
              className="h-9"
              value={creds.username}
              onChange={(e) => onCredsChange({ ...creds, username: e.target.value })}
              spellCheck={false}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="l-pass">Password</Label>
            <PasswordInput
              id="l-pass"
              className="h-9"
              value={creds.password}
              onChange={(e) => onCredsChange({ ...creds, password: e.target.value })}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-6">
          <Choice
            label="Playlist"
            value={type}
            onChange={setType}
            options={[
              { value: "m3u_plus", label: "M3U Plus (logos, groups)" },
              { value: "m3u", label: "M3U basic" },
            ]}
          />
          <Choice
            label="Stream format"
            value={output}
            onChange={setOutput}
            options={[
              { value: "ts", label: "MPEG-TS" },
              { value: "m3u8", label: "HLS" },
            ]}
          />
        </div>
      </div>

      {links.length > 0 ? (
        <div className="flex flex-col gap-4 rounded-xl bg-card px-5 py-4 ring-1 ring-border">
          {links.map((l) => (
            <div key={l.label} className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">{l.label}</span>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-1.5 font-mono text-xs" title={l.url}>
                  {l.url}
                </code>
                <CopyButton value={l.url} />
                {l.open && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Open in a new tab"
                    onClick={() => window.open(l.url, "_blank", "noopener")}
                  >
                    <ExternalLink />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Fill in the server, username and password to get the links.</p>
      )}
    </div>
  )
}
