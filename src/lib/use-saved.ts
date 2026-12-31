'use client'

import {
  useQueries,
  useQueryClient,
  type UseQueryResult
} from '@tanstack/react-query'
import { useAtomValue } from 'jotai'
import { useMemo } from 'react'
import type { CompactProduct, StoreCatalog } from './catalog-types'
import { savedAtom, type Saved } from './saved'
import { catalogQuery } from './use-catalogs'

export interface SavedNow extends Saved {
  /** The product today, or as saved while its store hasn't been read. */
  now: CompactProduct
  /** How much cheaper it is than when she saved it. */
  dropCents: number
}

const combine = (results: UseQueryResult<StoreCatalog>[]) =>
  results.flatMap(r => r.data ?? [])

/**
 * Saved items against today's catalogs. Brands already on screen are always
 * current; the rest are only fetched once the list is open.
 */
export function useSaved(open: boolean): SavedNow[] {
  const queryClient = useQueryClient()
  const saved = useAtomValue(savedAtom)
  const storeIds = useMemo(
    () => [...new Set(saved.map(s => s.product.storeId))],
    [saved]
  )

  const catalogs = useQueries({
    combine,
    queries: storeIds.map(id => ({
      ...catalogQuery(queryClient, id),
      enabled: open
    }))
  })

  return useMemo(
    () =>
      saved.map(s => {
        const now =
          catalogs
            .find(c => c.store.id === s.product.storeId)
            ?.items.find(p => p.id === s.product.id) ?? s.product

        return {
          ...s,
          now,
          dropCents: now.available
            ? Math.max(0, s.product.priceCents - now.priceCents)
            : 0
        }
      }),
    [saved, catalogs]
  )
}
