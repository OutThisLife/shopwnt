import { ShopClient } from '~/components/shop-client'
import {
  DEFAULT_ACTIVE_STORES,
  isValidStoreId,
  normalizeStoreId,
  type StoreCatalog
} from '~/lib'
import { fetchCompactStoreCatalog } from '~/server/adapters'

const SSR_STORE_TIMEOUT_MS = 4_500
/** Cap huge stores in the initial RSC stream so HTML stays <400 KB; client upgrades full catalog from IDB/CDN. */
const SSR_MAX_ITEMS_PER_STORE = 180

const trimForSsr = (catalog: StoreCatalog): StoreCatalog => {
  if (catalog.items.length <= SSR_MAX_ITEMS_PER_STORE) {
    return catalog
  }
  const newest = [...catalog.items]
    .sort((a, b) => b.arrivedSec - a.arrivedSec)
    .slice(0, SSR_MAX_ITEMS_PER_STORE)
  return {
    ...catalog,
    partial: true,
    items: newest
  }
}

const fetchWithTimeout = <T,>(
  promise: Promise<T>,
  ms: number
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`SSR catalog timeout (${ms}ms)`)),
      ms
    )
    promise.then(
      val => {
        clearTimeout(timer)
        resolve(val)
      },
      err => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })

const resolveInitialStores = (
  rawBrands: string | string[] | undefined
): { storeIds: string[]; explicit: boolean } => {
  const raw = Array.isArray(rawBrands) ? rawBrands.join(',') : (rawBrands ?? '')
  if (raw.trim()) {
    const parsed = [
      ...new Set(
        raw
          .split(',')
          .map(normalizeStoreId)
          .filter(id => id && isValidStoreId(id))
      )
    ]
    if (parsed.length) {
      return { storeIds: parsed.slice(0, 6).sort(), explicit: true }
    }
  }
  return { storeIds: [...DEFAULT_ACTIVE_STORES].sort(), explicit: false }
}

export default async function Page({
  searchParams
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const { storeIds, explicit } = resolveInitialStores(params.brands)

  const settled = await Promise.allSettled(
    storeIds.map(id =>
      fetchWithTimeout(fetchCompactStoreCatalog(id), SSR_STORE_TIMEOUT_MS)
    )
  )

  const initialCatalogs: StoreCatalog[] = settled
    .filter(
      (r): r is PromiseFulfilledResult<StoreCatalog> => r.status === 'fulfilled'
    )
    .map(r => trimForSsr(r.value))

  return (
    <ShopClient
      initialCatalogs={initialCatalogs}
      initialStoreIds={explicit ? storeIds : undefined}
    />
  )
}
