'use client'

import { ArrowUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '~/lib/utils'
import { Button } from './ui/button'

/**
 * Back-to-top button driven by an IntersectionObserver on a fixed-offset
 * sentinel (zero scroll event listeners on the main thread).
 */
export function ScrollTop() {
  const [show, setShow] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return

    const io = new IntersectionObserver(
      entries => {
        const entry = entries.at(-1)
        if (!entry) return
        // Show once the 600px top sentinel scrolls above the viewport.
        setShow(!entry.isIntersecting && entry.boundingClientRect.top < 0)
      },
      { threshold: 0 }
    )

    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute top-[600px] left-0 h-px w-px"
        ref={sentinelRef}
      />
      <Button
        aria-hidden={!show}
        aria-label="Back to top"
        className={cn(
          'fixed bottom-4 left-4 z-50 size-10 rounded-full shadow-lg transition-all sm:bottom-6 sm:left-6',
          show
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-2 opacity-0'
        )}
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        size="icon"
        tabIndex={show ? 0 : -1}
        variant="secondary">
        <ArrowUp className="size-4" />
      </Button>
    </>
  )
}

export default ScrollTop
