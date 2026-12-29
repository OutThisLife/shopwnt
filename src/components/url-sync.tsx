'use client'

import { atom, useAtom, useSetAtom } from 'jotai'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  facetsAtom,
  isValidStoreId,
  normalizeStoreId,
  resolveSortId,
  searchAtom,
  slugsAtom,
  sortAtom
} from '~/lib'

export const urlSyncReadyAtom = atom(false)

const encodeFacets = (facets: Record<string, string[]>) =>
  Object.entries(facets)
    .filter(([, v]) => v.length)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([k, v]) =>
        `${encodeURIComponent(k)}:${v.map(encodeURIComponent).join('|')}`
    )
    .join(',')

const safeDecode = (s: string): string => {
  try {
    return decodeURIComponent(s)
  } catch {
    return ''
  }
}

const decodeFacets = (raw: string): Record<string, string[]> =>
  Object.fromEntries(
    raw
      .split(',')
      .map(part => {
        const at = part.indexOf(':')
        if (at < 1) return null

        const key = safeDecode(part.slice(0, at))
        const values = part
          .slice(at + 1)
          .split('|')
          .map(safeDecode)
          .filter(Boolean)

        return key && values.length ? ([key, values] as const) : null
      })
      .filter(Boolean) as (readonly [string, string[]])[]
  )

export function UrlSync() {
  const params = useSearchParams()
  const pathname = usePathname()

  const [search, setSearch] = useAtom(searchAtom)
  const [sort, setSort] = useAtom(sortAtom)
  const [slugs, setSlugs] = useAtom(slugsAtom)
  const [facets, setFacets] = useAtom(facetsAtom)
  const setUrlReady = useSetAtom(urlSyncReadyAtom)

  const [ready, setReady] = useState(false)

  useEffect(() => {
    const q = params?.get('q') ?? null
    const s = resolveSortId(params?.get('sort'))
    const b = params?.get('brands') ?? null
    const f = params?.get('filters') ?? null

    if (q !== null) setSearch(q)
    if (s) setSort(s)
    if (f) setFacets(decodeFacets(f))

    if (b !== null) {
      const list = [
        ...new Set(
          b
            .split(',')
            .map(normalizeStoreId)
            .filter(id => id && isValidStoreId(id))
        )
      ]

      if (list.length) {
        setSlugs(prev => {
          const next: Record<string, boolean> = {}
          for (const k of Object.keys(prev)) {
            const norm = normalizeStoreId(k)
            if (norm && isValidStoreId(norm)) {
              next[norm] = false
            }
          }
          for (const k of list) {
            next[k] = true
          }
          return next
        })
      }
    }

    setReady(true)
    setUrlReady(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const live = resolveSortId(sort)
    if (live && live !== sort) {
      setSort(live)
    }
  }, [sort, setSort])

  useEffect(() => {
    if (!ready) return

    const next = new URLSearchParams()

    if (search) next.set('q', search)
    if (sort !== 'newest') next.set('sort', sort)

    const active = Object.entries(slugs)
      .filter(([, v]) => v)
      .map(([k]) => k)

    if (active.length) next.set('brands', active.join(','))

    const filters = encodeFacets(facets)
    if (filters) next.set('filters', filters)

    const qs = next.toString()
    const path = pathname ?? '/'

    window.history.replaceState(
      window.history.state,
      '',
      qs ? `${path}?${qs}` : path
    )
  }, [ready, search, sort, slugs, facets, pathname])

  return null
}

export default UrlSync
