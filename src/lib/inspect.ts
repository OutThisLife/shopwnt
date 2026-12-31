import type { InspectResult } from '~/pages/api/inspect'
import type { StoreKind } from './catalog-types'

export const fetchInspect = async (url: string): Promise<InspectResult> => {
  const res = await fetch(`/api/inspect?u=${encodeURIComponent(url)}`)
  const json = await res.json()
  if (!res.ok) {
    throw new Error(json?.error ?? 'Could not load sizes')
  }
  return json as InspectResult
}

/** Stores whose sizes only exist on the product page, so they're read on demand. */
export const isScraped = (kind: StoreKind): boolean =>
  kind === 'omighty' || kind === 'universal'

export const inspectQuery = (url: string) => ({
  queryKey: ['inspect', url] as const,
  queryFn: () => fetchInspect(url)
})
