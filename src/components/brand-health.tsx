'use client'

import { useAtom, useAtomValue } from 'jotai'
import { useEffect, useRef } from 'react'
import { slugsAtom } from '~/lib'
import { urlSyncReadyAtom } from './url-sync'

/**
 * Advisory reachability check scheduled via `requestIdleCallback` so it NEVER
 * gates `activeSlugsAtom`, initial paint, or hydration.
 */
export function BrandHealthcheck() {
  const urlReady = useAtomValue(urlSyncReadyAtom)
  const [slugs, setSlugs] = useAtom(slugsAtom)
  const ran = useRef(false)

  useEffect(() => {
    if (!urlReady || ran.current) {
      return
    }

    const keys = Object.keys(slugs)

    if (!keys.length) {
      ran.current = true
      return
    }

    let cancelled = false

    const run = async () => {
      try {
        const res = await fetch(
          `/api/health?slugs=${keys.map(encodeURIComponent).join(',')}`
        )
        const json = (await res.json().catch(() => null)) as {
          results?: Record<string, boolean>
        } | null

        if (cancelled) return
        ran.current = true

        const results = json?.results ?? {}
        const failed = res.ok ? keys.filter(k => results[k] === false) : []

        if (failed.length) {
          setSlugs(prev => {
            const next = { ...prev }
            for (const k of failed) {
              delete next[k]
            }
            return next
          })
        }
      } catch {
        // Advisory probe; ignore transient network failures.
      }
    }

    const win = window as Window & {
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout: number }
      ) => number
      cancelIdleCallback?: (id: number) => void
    }

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => void run(), {
        timeout: 4_000
      })
      return () => {
        cancelled = true
        win.cancelIdleCallback?.(idleId)
      }
    }

    const timerId = setTimeout(() => void run(), 1_500)
    return () => {
      cancelled = true
      clearTimeout(timerId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlReady])

  return null
}

export default BrandHealthcheck
