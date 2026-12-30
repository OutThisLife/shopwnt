'use client'

import {
  useQueries,
  useQueryClient,
  type QueryClient
} from '@tanstack/react-query'
import { useSetAtom } from 'jotai'
import { useEffect, useMemo, useRef } from 'react'
import { storeNamesAtom } from './atoms'
import type { StoreCatalog } from './catalog-types'
import {
  getCachedCatalog,
  pruneCachedCatalogs,
  setCachedCatalog
} from './idb-cache'

const CATALOG_STALE_MS = 3 * 60_000

const fetchCatalogWithSWR = async (
  storeId: string,
  cached: StoreCatalog | undefined,
  signal?: AbortSignal
): Promise<StoreCatalog> => {
  const headers: Record<string, string> = {}
  if (cached?.etag) {
    headers['If-None-Match'] = cached.etag
  }

  const res = await fetch(`/api/catalog?id=${encodeURIComponent(storeId)}`, {
    headers,
    signal
  })

  const unchanged = res.status === 304 ? cached : undefined

  if (!unchanged && !res.ok) {
    if (cached) return cached
    const err = (await res.json().catch(() => null)) as {
      error?: string
    } | null
    throw new Error(err?.error ?? `Failed to load ${storeId} (${res.status})`)
  }

  const fresh: StoreCatalog = unchanged
    ? { ...unchanged, fetchedAt: Date.now() }
    : await res.json()
  void setCachedCatalog(fresh).then(() => pruneCachedCatalogs(32))
  return fresh
}

export const catalogQuery = (queryClient: QueryClient, storeId: string) => ({
  queryKey: ['catalog', storeId] as const,
  staleTime: CATALOG_STALE_MS,
  gcTime: 30 * 60_000,
  retry: 1,
  queryFn: ({ signal }: { signal: AbortSignal }) => {
    const current = queryClient.getQueryData<StoreCatalog>(['catalog', storeId])
    return fetchCatalogWithSWR(
      storeId,
      current?.partial ? undefined : current,
      signal
    )
  }
})

/**
 * Loads per-store compact catalogs in parallel with:
 * 1. Synchronous RSC initialCatalogs seeding (0ms first paint)
 * 2. Fast IndexedDB SWR hydration (<15ms for custom/repeat stores)
 * 3. Conditional ETag (`If-None-Match` -> `304`) background revalidation
 */
export function useStoreCatalogs(
  slugs: string[],
  initialCatalogs: StoreCatalog[] = []
) {
  const queryClient = useQueryClient()
  const setStoreNames = useSetAtom(storeNamesAtom)
  const hydratedIdb = useRef(new Set<string>())

  const initialById = useMemo(
    () => new Map(initialCatalogs.map(c => [c.store.id, c])),
    [initialCatalogs]
  )

  // Persist full RSC catalogs to IndexedDB and warm React Query cache.
  // Partial preview catalogs hydrate full data from IDB/network without overwriting IDB.
  useEffect(() => {
    for (const catalog of initialCatalogs) {
      if (catalog.partial) continue
      if (!queryClient.getQueryData(['catalog', catalog.store.id])) {
        queryClient.setQueryData(['catalog', catalog.store.id], catalog, {
          updatedAt: catalog.fetchedAt
        })
      }
      void setCachedCatalog(catalog)
    }
  }, [initialCatalogs, queryClient])

  useEffect(() => {
    let cancelled = false

    for (const slug of slugs) {
      if (hydratedIdb.current.has(slug)) continue
      hydratedIdb.current.add(slug)

      const existing = queryClient.getQueryData<StoreCatalog>([
        'catalog',
        slug
      ])
      if (existing && !existing.partial) continue

      void getCachedCatalog(slug).then(entry => {
        if (cancelled || !entry?.catalog) return
        const current = queryClient.getQueryData<StoreCatalog>([
          'catalog',
          slug
        ])
        if (!current || current.partial) {
          queryClient.setQueryData(['catalog', slug], entry.catalog, {
            updatedAt: entry.savedAt
          })
        }
      })
    }

    return () => {
      cancelled = true
    }
  }, [slugs, queryClient])

  const results = useQueries({
    queries: slugs.map(storeId => {
      const seed = initialById.get(storeId)
      const isPartial = !!seed?.partial
      return {
        ...catalogQuery(queryClient, storeId),
        refetchOnWindowFocus: true,
        initialData: seed,
        // Partial SSR previews start stale (0) so React Query immediately upgrades
        // to the full catalog via IDB/CDN while keeping first paint instant.
        initialDataUpdatedAt: isPartial ? 0 : seed?.fetchedAt
      }
    })
  })

  const catalogs = useMemo(
    () =>
      results
        .map(r => r.data)
        .filter((c): c is StoreCatalog => Boolean(c)),
    [results]
  )

  // Sync canonical storefront display names into `storeNamesAtom` so BrandFilter
  // and CommandPalette always have accurate names with zero `/api/brand` calls.
  useEffect(() => {
    if (!catalogs.length) return
    setStoreNames(prev => {
      let changed = false
      const next = { ...prev }
      for (const c of catalogs) {
        if (c.store.name && next[c.store.id] !== c.store.name) {
          next[c.store.id] = c.store.name
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [catalogs, setStoreNames])

  const isLoading = results.some(r => r.isPending && !r.data)
  const isFetching = results.some(r => r.isFetching)
  const allError =
    results.length > 0 &&
    catalogs.length === 0 &&
    results.every(r => r.isError)

  const refetchAll = () => {
    for (const r of results) {
      void r.refetch()
    }
  }

  return {
    catalogs,
    isLoading,
    isFetching,
    allError,
    refetchAll
  }
}
