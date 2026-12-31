'use client'

import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from './button'

/** Copies `text` and confirms inside itself. */
export function CopyButton({
  text,
  label,
  className
}: {
  text: string
  label: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return

    const id = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(id)
  }, [copied])

  return (
    <Button
      aria-label={copied ? 'Copied' : label}
      className={className}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => toast.error("Couldn't copy. Your browser blocked it.")
        )
      }
      size="icon"
      title={label}
      type="button"
      variant="secondary">
      {copied ? (
        <Check className="size-5" strokeWidth={1.5} />
      ) : (
        <Copy className="size-5" strokeWidth={1.5} />
      )}
    </Button>
  )
}
