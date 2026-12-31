import { atom } from 'jotai'
import { atomWithStorage } from 'jotai/utils'
import type { CompactProduct, StoreMeta } from './catalog-types'

export interface Saved {
  key: string
  /** The product as it was when she saved it, price included. */
  product: CompactProduct
  store: StoreMeta
  savedAt: number
}

export const savedKey = (product: CompactProduct): string =>
  `${product.storeId}::${product.id}`

export const savedAtom = atomWithStorage<Saved[]>('shopwnt:saved:v1', [])

export const savedKeysAtom = atom(
  get => new Set(get(savedAtom).map(s => s.key))
)

/** Saves or unsaves. Returns the undo, which leaves every other save alone. */
export const toggleSavedAtom = atom(
  null,
  (get, set, product: CompactProduct, store: StoreMeta) => {
    const key = savedKey(product)
    const was = get(savedAtom).find(s => s.key === key)

    const put = (entry?: Saved) =>
      set(
        savedAtom,
        [
          ...get(savedAtom).filter(s => s.key !== key),
          ...(entry ? [entry] : [])
        ].sort((a, b) => b.savedAt - a.savedAt)
      )

    put(was ? undefined : { key, product, store, savedAt: Date.now() })

    return () => put(was)
  }
)
