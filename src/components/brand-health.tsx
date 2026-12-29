'use client'

import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { useEffect, useRef } from 'react'
import { brandsReadyAtom, slugsAtom } from '~/lib'
import { urlSyncReadyAtom } from './url-sync'

/**
 * On load, probe every persisted brand; drop any store that no longer
 * responds. The probe doesn't gate the grid: brands are marked ready
 * immediately so products and facets start fetching on the first paint, and a
 * dead store just contributes an empty catalog until the prune removes it.
 */
export function BrandHealthcheck() {
  const urlReady = useAtomValue(urlSyncReadyAtom)
  const [slugs, setSlugs] = useAtom(slugsAtom)
  const setReady = useSetAtom(brandsReadyAtom)
  const ran = useRef(false)

  useEffect(() => {
    if (!urlReady || ran.current) {
      return
    }

    setReady(true)

    const keys = Object.keys(slugs)

    if (!keys.length) {
      ran.current = true

      return
    }

    let cancelled = false

    ;(async () => {
      try {
        const res = await fetch(
          `/api/health?slugs=${keys.map(encodeURIComponent).join(',')}`
        )
        const json = (await res.json().catch(() => null)) as {
          results?: Record<string, boolean>
        } | null

        if (cancelled) {
          return
        }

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
        // The probe is advisory; a network blip shouldn't touch the brand list.
      }
    })()

    return () => {
      cancelled = true
    }
    // Run once after URL hydration; slugs at that moment is the source of truth.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlReady])

  return null
}

export default BrandHealthcheck
