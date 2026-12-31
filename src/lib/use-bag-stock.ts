'use client'

import {
  useQueries,
  useQueryClient,
  type QueryClient,
  type UseQueryResult
} from '@tanstack/react-query'
import { useMemo } from 'react'
import { isNamed } from './bag-options'
import type { CartItem } from './cart-atoms'
import { inspectQuery, isScraped } from './inspect'
import { catalogQuery } from './use-catalogs'

export interface Stock {
  available: boolean
  priceCents: number | null
}

/** Reopening the bag reuses a check this recent; stores rate-limit hard. */
const STOCK_STALE_MS = 15_000

const fromProductPage = async (
  queryClient: QueryClient,
  item: CartItem
): Promise<Stock> => {
  const { variants } = await queryClient.fetchQuery({
    ...inspectQuery(item.url),
    retry: false,
    staleTime: STOCK_STALE_MS
  })
  const byId = variants.find(v => String(v.id) === item.variantId)
  const size = item.sizeLabel.trim().toLowerCase()
  const unsized = !isNamed({ label: size }) || size === 'one size'

  // Shopify ids are exact; scraped pages number their variants by position.
  const matched =
    item.storeKind === 'shopify'
      ? byId
      : (variants.find(v => v.title.trim().toLowerCase() === size) ??
        byId ??
        (unsized ? variants[0] : undefined))

  if (matched) {
    return {
      available: matched.available,
      priceCents: matched.price > 0 ? matched.price : null
    }
  }

  // A Shopify store read through the scraper has no ids to match on.
  if (
    item.storeKind === 'shopify' &&
    !variants.some(v => /\/cart\/\d+:\d+/.test(v.cartUrl))
  ) {
    throw new Error('No Shopify ids to match')
  }

  return { available: false, priceCents: null }
}

const fromCatalog = async (
  queryClient: QueryClient,
  item: CartItem
): Promise<Stock> => {
  const catalog = await queryClient.fetchQuery({
    ...catalogQuery(queryClient, item.storeId),
    staleTime: STOCK_STALE_MS
  })
  const product = catalog.items.find(p => p.id === item.productId)
  const live = product?.variants.find(v => v.id === item.variantId) ?? product

  if (!live) throw new Error(`${item.title} isn't in the catalog`)

  return { available: live.available, priceCents: live.priceCents }
}

const checkStock = (
  queryClient: QueryClient,
  item: CartItem
): Promise<Stock> => {
  if (isScraped(item.storeKind)) return fromProductPage(queryClient, item)
  if (item.storeKind === 'shopify') {
    return fromProductPage(queryClient, item).catch(() =>
      fromCatalog(queryClient, item)
    )
  }
  return fromCatalog(queryClient, item)
}

const combineStock = (results: UseQueryResult<Stock>[]) => ({
  stock: results.map(r => r.data),
  checking: results.some(r => r.isFetching)
})

/**
 * Current stock per bag item, checked each time the bag opens. An item whose
 * check fails keeps its last known answer.
 */
export function useBagStock(items: CartItem[], open: boolean) {
  const queryClient = useQueryClient()

  const { stock, checking } = useQueries({
    combine: combineStock,
    queries: items.map(item => ({
      queryKey: ['stock', item.key] as const,
      queryFn: () => checkStock(queryClient, item),
      enabled: open,
      staleTime: STOCK_STALE_MS,
      retry: false
    }))
  })

  const byKey = useMemo(
    () => new Map(items.map((item, i) => [item.key, stock[i]])),
    [items, stock]
  )

  return { stock: byKey, checking }
}
