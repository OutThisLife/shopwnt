import { atom } from 'jotai'
import { atomWithStorage, selectAtom } from 'jotai/utils'
import type { SetStateAction } from 'react'
import { sizeKey } from '~/server/normalize/sizes'
import type { FacetGroup } from './catalog-index'
import { normalizeStoreId } from './store-id'

export type SortField = 'price' | 'arrived' | 'revised'
export type SortDir = 'ASC' | 'DESC'
export type SortId =
  | 'newest'
  | 'oldest'
  | 'updated'
  | 'price_asc'
  | 'price_desc'

export interface SortOption {
  value: SortId
  label: string
  field: SortField
  dir: SortDir
}

export const SORT_OPTIONS: SortOption[] = [
  { value: 'newest', label: 'Newest', field: 'arrived', dir: 'DESC' },
  {
    value: 'updated',
    label: 'Recently updated',
    field: 'revised',
    dir: 'DESC'
  },
  { value: 'oldest', label: 'Oldest', field: 'arrived', dir: 'ASC' },
  {
    value: 'price_asc',
    label: 'Price: Low to High',
    field: 'price',
    dir: 'ASC'
  },
  {
    value: 'price_desc',
    label: 'Price: High to Low',
    field: 'price',
    dir: 'DESC'
  }
]

const LEGACY_SORT: Record<string, SortId> = { published: 'updated' }

export const resolveSortId = (id: string | null | undefined): SortId | null => {
  const v = LEGACY_SORT[id ?? ''] ?? id

  return SORT_OPTIONS.some(o => o.value === v) ? (v as SortId) : null
}

export const getSortOption = (id: SortId): SortOption =>
  SORT_OPTIONS.find(o => o.value === id) ?? SORT_OPTIONS[0]

export const DEFAULT_ACTIVE_STORES = [
  'o-mighty.com/products/NEW_PRODUCT',
  'galaxies13x',
  'fleurdumal'
] as const

export const DEFAULT_BRANDS: Record<string, boolean> = {
  fleurdumal: true,
  'for-love-lemons': false,
  'frame-denim': false,
  galaxies13x: true,
  loveshackfancy: false,
  'naked-cashmere': false,
  'nj-boutique-official': false,
  'o-mighty.com/products/NEW_PRODUCT': true,
  selkiecollection: false,
  'stripe-stare': false,
  veronicabeard: false
}

const DEFAULT_STORE_NAMES: Record<string, string> = {
  fleurdumal: 'Fleur du Mal',
  'for-love-lemons': 'For Love & Lemons',
  'frame-denim': 'FRAME',
  galaxies13x: 'Praying',
  loveshackfancy: 'LoveShackFancy',
  'naked-cashmere': 'NAKEDCASHMERE',
  'nj-boutique-official': 'NJ Boutique',
  'o-mighty.com/products/NEW_PRODUCT': 'O-Mighty · New',
  selkiecollection: 'Selkie',
  'stripe-stare': 'Stripe & Stare',
  veronicabeard: 'Veronica Beard'
}

const slugs = atomWithStorage<Record<string, boolean>>(
  'shopwnt:brands',
  DEFAULT_BRANDS
)

export const slugsAtom = atom(
  get => get(slugs),
  (get, set, arg: SetStateAction<Record<string, boolean>>) => {
    set(slugs, typeof arg === 'function' ? arg(get(slugs)) : arg)
  }
)

export const storeNamesAtom = atomWithStorage<Record<string, string>>(
  'shopwnt:store-names:v1',
  DEFAULT_STORE_NAMES
)

/** Stable catalog membership; toggling one brand must not redraw every row. */
export const brandSlugsAtom = selectAtom(
  slugsAtom,
  value => Object.keys(value),
  (a, b) => a.length === b.length && a.every((slug, i) => slug === b[i])
)

const perKey = <A, T>(id: (arg: A) => string, create: (arg: A) => T) => {
  const made = new Map<string, T>()

  return (arg: A) => {
    const key = id(arg)
    const hit = made.get(key)

    if (hit) {
      return hit
    }

    const next = create(arg)

    made.set(key, next)

    return next
  }
}

export const brandActiveAtom = perKey(
  (slug: string) => slug,
  (slug: string) =>
    atom(
      get => !!get(slugsAtom)[slug],
      (get, set) =>
        set(slugsAtom, current => ({
          ...current,
          [slug]: !get(slugsAtom)[slug]
        }))
    )
)

/**
 * Active store IDs are NEVER gated on BrandHealthcheck so RSC initial catalogs
 * and first paint render immediately at 0ms.
 */
export const activeSlugsAtom = atom(get =>
  Object.entries(get(slugsAtom))
    .filter(([, v]) => v)
    .map(([k]) => normalizeStoreId(k))
    .filter(Boolean)
    .sort()
)

export const sortAtom = atomWithStorage<SortId>('shopwnt:sort', 'newest')

export const searchAtom = atom('')

/** Selected canonical facet values, keyed by facet key (availability, category, size, color, price). */
const facets = atom<Record<string, string[]>>({})

export const facetsAtom = atom(
  get => get(facets),
  (get, set, arg: SetStateAction<Record<string, string[]>>) => {
    const next = typeof arg === 'function' ? arg(get(facets)) : arg

    set(
      facets,
      Object.fromEntries(Object.entries(next).filter(([, v]) => v.length > 0))
    )
  }
)

interface FacetValueKey {
  key: string
  value: string
}

export const facetValueAtom = perKey(
  ({ key, value }: FacetValueKey) => `${key}\u0000${value}`,
  ({ key, value }: FacetValueKey) =>
    atom(
      get => get(facetsAtom)[key]?.includes(value) ?? false,
      (_get, set) =>
        set(facetsAtom, current => {
          const values = current[key] ?? []

          return {
            ...current,
            [key]: values.includes(value)
              ? values.filter(item => item !== value)
              : [...values, value]
          }
        })
    )
)

export interface MySizesProfile {
  alpha: string[]
  dress: string[]
  waist: string[]
  bra: string[]
  shoe: string[]
  includeOneSize: boolean
  includeEquivalents: boolean
}

export const DEFAULT_MY_SIZES: MySizesProfile = {
  alpha: [],
  dress: [],
  waist: [],
  bra: [],
  shoe: [],
  includeOneSize: true,
  includeEquivalents: true
}

export const mySizesAtom = atomWithStorage<MySizesProfile>(
  'shopwnt:my-sizes:v1',
  DEFAULT_MY_SIZES
)

export const mySizesActiveAtom = atom(false)

export const mySizeKeysAtom = atom(get => {
  const p = get(mySizesAtom)
  const keys: string[] = []
  for (const s of p.alpha) keys.push(sizeKey('alpha', s))
  for (const s of p.dress) keys.push(sizeKey('dress_us', s))
  for (const s of p.waist) keys.push(sizeKey('waist', s))
  for (const s of p.bra) keys.push(sizeKey('bra', s))
  for (const s of p.shoe) keys.push(sizeKey('shoe_us', s))
  if (p.includeOneSize && keys.length > 0) keys.push(sizeKey('one_size', 'OS'))
  return keys
})

export const includeEquivalentsAtom = atomWithStorage<boolean>(
  'shopwnt:include-equiv:v1',
  true
)

export const includeUnknownSizesAtom = atomWithStorage<boolean>(
  'shopwnt:include-unknown-sizes:v1',
  true
)

export const facetCountAtom = atom(get => {
  const base = Object.values(get(facetsAtom)).reduce((n, v) => n + v.length, 0)
  return base + (get(mySizesActiveAtom) ? 1 : 0)
})

/** Live facet groups computed in <3ms by ShopClient's typed-array index. */
export const liveFacetsAtom = atom<FacetGroup[]>([])

/** True while any active store catalog is still loading its initial payload. */
export const catalogFetchingAtom = atom(false)

/** Palette visibility, shared so the toolbar can get out of its way. */
export const paletteAtom = atom(false)
