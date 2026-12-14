"use client"

import { useState } from "react"
import { Check, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"

export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  variant = "outline",
  className,
}: {
  value: string
  label?: string
  copiedLabel?: string
  variant?: "outline" | "ghost" | "secondary"
  className?: string
}) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard can be denied (non-secure context): the text stays selectable.
    }
  }

  return (
    <Button type="button" variant={variant} size="sm" onClick={copy} className={className} aria-live="polite">
      {copied ? <Check className="text-signal-good" /> : <Copy />}
      {copied ? copiedLabel : label}
    </Button>
  )
}
