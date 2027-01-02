'use client'

import { useEffect, type RefObject } from 'react'

/** How far she scrolls before it's gone. */
const TRAVEL = 140
/** How far it moves over that. */
const DRIFT = 28

/**
 * Lets a floating panel leave with the page: it drifts the way the products
 * move and fades as it goes. Stopping early brings it back.
 */
export function useScrollAway(
  ref: RefObject<HTMLElement | null>,
  onGone: () => void
) {
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let from = window.scrollY
    let byHand = -Infinity

    const place = (moved: number, settle: boolean) => {
      const el = ref.current
      if (!el) return
      const t = Math.min(Math.abs(moved) / TRAVEL, 1)

      el.style.transition = settle
        ? 'opacity 250ms cubic-bezier(.22,1,.36,1), translate 250ms cubic-bezier(.22,1,.36,1)'
        : 'none'
      el.style.opacity = `${1 - t}`
      el.style.translate = still ? '' : `0 ${-Math.sign(moved) * t * DRIFT}px`
    }

    const onHand = (e: Event) => {
      // Scrolling the panel's own list leaves the page where it is.
      if (!ref.current?.contains(e.target as Node)) byHand = e.timeStamp
    }

    // Results changing length can move the page too. That isn't her scrolling.
    const onScroll = (e: Event) => {
      if (e.timeStamp - byHand > 1000) {
        from = window.scrollY
        return
      }

      const moved = window.scrollY - from
      place(moved, false)
      if (Math.abs(moved) >= TRAVEL) onGone()
    }

    const onEnd = () => {
      from = window.scrollY
      place(0, true)
    }

    const passive = { passive: true }
    window.addEventListener('wheel', onHand, passive)
    window.addEventListener('touchmove', onHand, passive)
    window.addEventListener('scroll', onScroll, passive)
    window.addEventListener('scrollend', onEnd)

    return () => {
      window.removeEventListener('wheel', onHand)
      window.removeEventListener('touchmove', onHand)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('scrollend', onEnd)
    }
  }, [ref, onGone])
}
