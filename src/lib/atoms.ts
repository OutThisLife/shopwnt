import { atom } from 'jotai'
import { atomWithStorage, selectAtom } from 'jotai/utils'
import type { SetStateAction } from 'react'
import { sizeKey } from '~/server/normalize/sizes'
import type { FacetGroup } from './catalog-index'
import { parseSearchScope } from './search-scope'
import { normalizeStoreId, storeDisplayLabel } from './store-id'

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
    label: 'Updated',
    field: 'revised',
    dir: 'DESC'
  },
  { value: 'oldest', label: 'Oldest', field: 'arrived', dir: 'ASC' },
  {
    value: 'price_asc',
    label: 'Cheapest',
    field: 'price',
    dir: 'ASC'
  },
  {
    value: 'price_desc',
    label: 'Priciest',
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

const sameList = (a: string[] | null, b: string[] | null) =>
  a === b ||
  (!!a && !!b && a.length === b.length && a.every((s, i) => s === b[i]))

/** Stable catalog membership; toggling one brand must not redraw every row. */
export const brandSlugsAtom = selectAtom(
  slugsAtom,
  value => Object.keys(value),
  sameList
)

/** A to Z and nothing else, so a brand is always where she left it. */
export const brandOrderAtom = atom(get => {
  const names = get(storeNamesAtom)
  const label = (slug: string) => names[slug] ?? storeDisplayLabel(slug)

  return [...get(brandSlugsAtom)].sort((a, b) =>
    label(a).localeCompare(label(b))
  )
})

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
      (get, set) => {
        set(searchAtom, get(searchTermsAtom))
        set(slugsAtom, all => ({ ...all, [slug]: !all[slug] }))
      }
    )
)

const storeIds = (slugs: string[]) =>
  slugs.map(normalizeStoreId).filter(Boolean).sort()

const beforeOnlyAtom = atom<Record<string, boolean> | null>(null)

/** The one brand that's on, if it's the only one. Asking twice goes back. */
export const onlyBrandAtom = atom(
  get => {
    const all = get(slugsAtom)
    const on = Object.keys(all).filter(slug => all[slug])

    return {
      slug: on.length === 1 ? on[0] : null,
      canUndo: get(beforeOnlyAtom) !== null
    }
  },
  (get, set, slug: string) => {
    const all = get(slugsAtom)
    const only = get(onlyBrandAtom).slug
    const before = get(beforeOnlyAtom)
    const back = only === slug ? before : null

    // Hopping from one brand to the next still goes back to where she began.
    if (!only) set(beforeOnlyAtom, all)
    if (back) set(beforeOnlyAtom, null)

    set(searchAtom, get(searchTermsAtom))

    set(
      slugsAtom,
      Object.fromEntries(
        Object.keys(all).map(s => [s, back ? !!back[s] : s === slug])
      )
    )
  }
)

/**
 * Active store IDs are NEVER gated on BrandHealthcheck so RSC initial catalogs
 * and first paint render immediately at 0ms.
 */
export const activeSlugsAtom = atom(get =>
  storeIds(Object.keys(get(slugsAtom)).filter(k => get(slugsAtom)[k]))
)

export const sortAtom = atomWithStorage<SortId>('shopwnt:sort', 'newest')

export const searchAtom = atom('')

const searchScopeAtom = atom(get =>
  parseSearchScope(
    get(searchAtom),
    get(brandSlugsAtom),
    get(storeNamesAtom)
  )
)

/** The search without its `brand:` part. */
export const searchTermsAtom = atom(get => get(searchScopeAtom).terms)

/** Brands the search names, on or off. Null when it doesn't name any. */
export const scopedSlugsAtom = selectAtom(
  searchScopeAtom,
  ({ slugs }) => slugs && storeIds(slugs),
  sameList
)

/** The brands whose products are on screen. */
export const shownSlugsAtom = atom(
  get => get(scopedSlugsAtom) ?? get(activeSlugsAtom)
)

/** Selected canonical facet values, keyed by facet key (availability, category, size, color, price). */
type Facets = Record<string, string[]>

/** Sale and New are for browsing, so they start fresh. The rest is remembered. */
const BROWSING = new Set(['on_sale', 'unseen'])
const isBrowsing = (key: string, value: string) =>
  key === 'availability' && BROWSING.has(value)

const pickFacets = (all: Facets, browsing: boolean): Facets =>
  Object.fromEntries(
    Object.entries(all)
      .map(([k, vs]) => [k, vs.filter(v => isBrowsing(k, v) === browsing)] as const)
      .filter(([, vs]) => vs.length > 0)
  )

const browsingFacets = atom<Facets>({})
const savedFacets = atomWithStorage<Facets>('shopwnt:filters:v1', {})

export const facetsAtom = atom(
  (get): Facets => {
    const saved = get(savedFacets)
    const browsing = get(browsingFacets)
    const availability = [
      ...(saved.availability ?? []),
      ...(browsing.availability ?? [])
    ]
    return {
      ...saved,
      ...browsing,
      ...(availability.length > 0 && { availability })
    }
  },
  (get, set, arg: SetStateAction<Facets>) => {
    const next = typeof arg === 'function' ? arg(get(facetsAtom)) : arg

    set(savedFacets, pickFacets(next, false))
    set(browsingFacets, pickFacets(next, true))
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

export const mySizesActiveAtom = atomWithStorage(
  'shopwnt:my-sizes-on:v1',
  false
)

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

/** How the last search was read, when it had typos. */
export const correctedSearchAtom = atom<string | null>(null)

/** Live facet groups computed in <3ms by ShopClient's typed-array index. */
export const liveFacetsAtom = atom<FacetGroup[]>([])

/** Palette visibility, shared so the toolbar can get out of its way. */
export const paletteAtom = atom(false)
