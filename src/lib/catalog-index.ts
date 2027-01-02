import type {
  CanonicalCategory,
  CanonicalColor,
  CompactProduct,
  SizeFamily,
  StoreCatalog,
  StoreMeta
} from './catalog-types'
import type { SortId } from './atoms'
import {
  buildLexicon,
  readSearch,
  SLANG,
  wordTest,
  type Lexicon
} from './search-words'
import { shortStoreName } from './store-id'
import {
  SIZE_FAMILY_DISPLAY_ORDER,
  SIZE_FAMILY_LABELS,
  compareCanonicalSizes,
  expandEquivalentSizes,
  parseSize,
  parseSizeKey,
  sizeKey
} from '~/server/normalize/sizes'
import {
  CANONICAL_CATEGORIES,
  CANONICAL_COLORS
} from '~/server/normalize/taxonomy'

export interface FacetValue {
  value: string
  label: string
  count: number
}

export interface FacetGroup {
  key: string
  label: string
  family?: Exclude<SizeFamily, 'kids'>
  values: FacetValue[]
}

export interface PriceBucket {
  id: string
  label: string
  minCents: number
  maxCents: number
}

export const PRICE_BUCKETS: readonly PriceBucket[] = [
  { id: 'under_50', label: 'Under $50', minCents: 0, maxCents: 4999 },
  { id: '50_100', label: '$50 – $100', minCents: 5000, maxCents: 10000 },
  { id: '100_200', label: '$100 – $200', minCents: 10001, maxCents: 20000 },
  { id: 'over_200', label: '$200+', minCents: 20001, maxCents: Number.MAX_SAFE_INTEGER }
]

export interface IndexedItem {
  product: CompactProduct
  store: StoreMeta
  /** Precomputed bucket index (0..3). */
  priceBucketIdx: number
}

export interface CatalogIndex {
  items: IndexedItem[]
  stores: StoreMeta[]
  priceCents: Int32Array
  arrivedSec: Float64Array
  revisedSec: Float64Array
  available: Uint8Array
  sizesKnown: Uint8Array
  categoryIdx: Int16Array
  colorIdx: Int16Array
  /** 14-bit bitmasks of canonical colors across all / available variants (0 allocations per item). */
  allColorMask: Uint16Array
  availColorMask: Uint16Array
  /** Precomputed index permutations per SortId so switching sort is <0.1ms. */
  orders: Record<SortId, Int32Array>
}

const CAT_TO_IDX = new Map<CanonicalCategory, number>(
  CANONICAL_CATEGORIES.map((c, i) => [c, i])
)
const COLOR_TO_IDX = new Map<CanonicalColor, number>(
  CANONICAL_COLORS.map((c, i) => [c, i])
)

const colorBit = (c: CanonicalColor | null | undefined): number => {
  if (!c) return 0
  const idx = COLOR_TO_IDX.get(c)
  return idx === undefined ? 0 : 1 << idx
}

/** Resolve a variant's effective canonical color without overriding explicit unrecognized `null`. */
const resolveVariantColor = (
  variantColor: CanonicalColor | null | undefined,
  productColor: CanonicalColor | null
): CanonicalColor | null =>
  variantColor === undefined ? productColor : variantColor

const priceBucketIndex = (cents: number): number => {
  if (cents <= 4999) return 0
  if (cents <= 10000) return 1
  if (cents <= 20000) return 2
  return 3
}

/**
 * Build a flat typed-array + pre-sorted index over loaded StoreCatalog[].
 * Uses Uint16Array color bitmasks instead of per-item Sets so 5,000+ products
 * build cleanly in <15ms with minimal GC pressure.
 */
export const buildCatalogIndex = (catalogs: StoreCatalog[]): CatalogIndex => {
  let total = 0
  for (let c = 0; c < catalogs.length; c++) {
    total += catalogs[c].items.length
  }

  const items = new Array<IndexedItem>(total)
  const stores: StoreMeta[] = new Array(catalogs.length)
  const priceCents = new Int32Array(total)
  const arrivedSec = new Float64Array(total)
  const revisedSec = new Float64Array(total)
  const available = new Uint8Array(total)
  const sizesKnown = new Uint8Array(total)
  const categoryIdx = new Int16Array(total)
  const colorIdx = new Int16Array(total)
  const allColorMask = new Uint16Array(total)
  const availColorMask = new Uint16Array(total)

  let cursor = 0
  for (let c = 0; c < catalogs.length; c++) {
    const cat = catalogs[c]
    const store = { ...cat.store, name: shortStoreName(cat.store.name) }
    stores[c] = store
    const catItems = cat.items

    for (let j = 0; j < catItems.length; j++) {
      const product = catItems[j]
      const i = cursor++

      let allMask = 0
      let availMask = 0
      const variants = product.variants

      if (variants.length > 0) {
        for (let k = 0; k < variants.length; k++) {
          const v = variants[k]
          const vc = resolveVariantColor(v.colorFamily, product.colorFamily)
          const bit = colorBit(vc)
          if (bit) {
            allMask |= bit
            if (v.available) availMask |= bit
          }
        }
      } else if (product.colorFamily) {
        const bit = colorBit(product.colorFamily)
        allMask = bit
        if (product.available) availMask = bit
      }

      items[i] = {
        product,
        store,
        priceBucketIdx: priceBucketIndex(product.priceCents)
      }
      priceCents[i] = product.priceCents
      arrivedSec[i] = product.arrivedSec
      revisedSec[i] = product.revisedSec
      available[i] = product.available ? 1 : 0
      sizesKnown[i] = product.sizesKnown ? 1 : 0
      categoryIdx[i] = product.category
        ? (CAT_TO_IDX.get(product.category) ?? -1)
        : -1
      colorIdx[i] = product.colorFamily
        ? (COLOR_TO_IDX.get(product.colorFamily) ?? -1)
        : -1
      allColorMask[i] = allMask
      availColorMask[i] = availMask
    }
  }

  const makeOrder = (cmp: (a: number, b: number) => number): Int32Array => {
    const arr = new Int32Array(total)
    for (let i = 0; i < total; i++) arr[i] = i
    arr.sort(cmp)
    return arr
  }

  const orders: Record<SortId, Int32Array> = {
    newest: makeOrder((a, b) => arrivedSec[b] - arrivedSec[a] || a - b),
    oldest: makeOrder((a, b) => arrivedSec[a] - arrivedSec[b] || a - b),
    updated: makeOrder((a, b) => revisedSec[b] - revisedSec[a] || a - b),
    price_asc: makeOrder((a, b) => {
      const pa = priceCents[a] > 0 ? priceCents[a] : 1e9
      const pb = priceCents[b] > 0 ? priceCents[b] : 1e9
      return pa - pb || arrivedSec[b] - arrivedSec[a]
    }),
    price_desc: makeOrder(
      (a, b) => priceCents[b] - priceCents[a] || arrivedSec[b] - arrivedSec[a]
    )
  }

  return {
    items,
    stores,
    priceCents,
    arrivedSec,
    revisedSec,
    available,
    sizesKnown,
    categoryIdx,
    colorIdx,
    allColorMask,
    availColorMask,
    orders
  }
}

export interface ParsedQuery {
  raw: string
  minPriceCents: number | null
  maxPriceCents: number | null
  inStockOnly: boolean
  onSaleOnly: boolean
  sizeKeys: string[]
  colors: CanonicalColor[]
  categories: CanonicalCategory[]
  tokens: string[]
}

const QUERY_CATEGORY_WORDS: Record<string, CanonicalCategory> = {
  top: 'Tops',
  tops: 'Tops',
  dress: 'Dresses',
  dresses: 'Dresses',
  bottom: 'Bottoms',
  bottoms: 'Bottoms',
  outerwear: 'Outerwear',
  knitwear: 'Knitwear',
  set: 'Sets',
  sets: 'Sets',
  swim: 'Swim',
  swimwear: 'Swim',
  bikini: 'Swim',
  intimates: 'Intimates',
  lingerie: 'Intimates',
  shoe: 'Shoes',
  shoes: 'Shoes',
  bag: 'Bags',
  bags: 'Bags',
  accessory: 'Accessories',
  accessories: 'Accessories',
  purse: 'Bags',
  purses: 'Bags',
  handbag: 'Bags',
  handbags: 'Bags'
}

/**
 * Strict pure-color keyword table for smart search queries.
 * Deliberately excludes fabric/motif/style words like "denim", "linen",
 * "ballet", "bridal", "cherry", "floral", "leopard", "sequin", "pearl" so they
 * remain free-text search tokens rather than hijacking color filtering.
 */
const STRICT_QUERY_COLORS: Record<string, CanonicalColor> = {
  black: 'Black',
  noir: 'Black',
  white: 'White / Ivory',
  ivory: 'White / Ivory',
  grey: 'Grey',
  gray: 'Grey',
  charcoal: 'Grey',
  beige: 'Beige / Cream',
  cream: 'Beige / Cream',
  ecru: 'Beige / Cream',
  tan: 'Beige / Cream',
  nude: 'Beige / Cream',
  oatmeal: 'Beige / Cream',
  taupe: 'Beige / Cream',
  brown: 'Brown',
  espresso: 'Brown',
  chocolate: 'Brown',
  camel: 'Brown',
  mocha: 'Brown',
  pink: 'Pink',
  blush: 'Pink',
  magenta: 'Pink',
  fuchsia: 'Pink',
  rose: 'Pink',
  red: 'Red',
  crimson: 'Red',
  burgundy: 'Red',
  maroon: 'Red',
  wine: 'Red',
  orange: 'Orange',
  peach: 'Orange',
  coral: 'Orange',
  rust: 'Orange',
  terracotta: 'Orange',
  yellow: 'Yellow',
  mustard: 'Yellow',
  lemon: 'Yellow',
  green: 'Green',
  emerald: 'Green',
  olive: 'Green',
  sage: 'Green',
  mint: 'Green',
  blue: 'Blue',
  navy: 'Blue',
  cobalt: 'Blue',
  teal: 'Blue',
  turquoise: 'Blue',
  aqua: 'Blue',
  cyan: 'Blue',
  purple: 'Purple',
  lavender: 'Purple',
  lilac: 'Purple',
  violet: 'Purple',
  plum: 'Purple',
  gold: 'Metallic',
  silver: 'Metallic',
  metallic: 'Metallic',
  multicolor: 'Multi / Print',
  rainbow: 'Multi / Print'
}

const EXPLICIT_QUERY_ALPHA = new Set([
  'xxs',
  'xs',
  'xl',
  'xxl',
  '1x',
  '2x',
  '3x',
  '4x',
  '5x',
  '6x',
  'small',
  'medium',
  'large'
])

/** Words the parser understands whether or not a product uses them. */
const KNOWN_WORDS: ReadonlySet<string> = new Set([
  ...Object.keys(QUERY_CATEGORY_WORDS),
  ...Object.keys(STRICT_QUERY_COLORS),
  ...EXPLICIT_QUERY_ALPHA,
  ...SLANG,
  ...'size one under below max over above min sale stock instock available'.split(
    ' '
  )
])

const lexicons = new WeakMap<CatalogIndex, Lexicon>()

/** Only built once she searches, then kept with its index. */
const lexiconOf = (index: CatalogIndex): Lexicon => {
  const kept = lexicons.get(index)
  if (kept) return kept

  const made = buildLexicon(index.items.map(i => i.product.searchHay))
  lexicons.set(index, made)
  return made
}

/**
 * Smart natural-language search parser:
 * e.g. "pink dress xs under 100", "black corset in stock", "$50-$120 skirt"
 * Extracts structured constraints on top of fast token matching.
 */
export const parseSmartQuery = (raw: string): ParsedQuery => {
  let rest = raw.trim()
  let minPriceCents: number | null = null
  let maxPriceCents: number | null = null
  let inStockOnly = false
  let onSaleOnly = false
  const sizeKeys: string[] = []
  const colors: CanonicalColor[] = []
  const categories: CanonicalCategory[] = []

  if (!rest) {
    return {
      raw,
      minPriceCents,
      maxPriceCents,
      inStockOnly,
      onSaleOnly,
      sizeKeys,
      colors,
      categories,
      tokens: []
    }
  }

  // 1. Extract explicit "size <token>" FIRST so "size 8-10" or "size 26-28" is
  //    never misparsed as a numeric price range.
  rest = rest.replace(/(?:^|\s)size\s+([a-z0-9./–-]+)(?=\s|$)/gi, (full, val) => {
    const parsed = parseSize(val)
    if (parsed.family && parsed.canonicalSizes.length) {
      for (const c of parsed.canonicalSizes) {
        sizeKeys.push(sizeKey(parsed.family, c))
      }
      return ' '
    }
    return full
  })

  // "one size" phrase
  rest = rest.replace(/(?:^|\s)one\s+size(?=\s|$)/gi, () => {
    sizeKeys.push(sizeKey('one_size', 'OS'))
    return ' '
  })

  // 2. Price range: "$50-$120", "$20-$40", "50 to 120", or bare "50-120" (lo >= 45)
  //    Low bare ranges without `$` or `to` (like "jeans 26-28" or "8-10") stay free text.
  rest = rest.replace(
    /(?:^|\s)(\$?)(\d{1,5})(\s*[-–]\s*|\s+to\s+)(\$?)(\d{1,5})(?=\s|$)/gi,
    (full, s1, lo, sep, s2, hi) => {
      const a = Number.parseInt(lo, 10)
      const b = Number.parseInt(hi, 10)
      const hasDollarOrTo = Boolean(s1 || s2 || /to/i.test(sep))
      if (a <= b && (hasDollarOrTo || a >= 45)) {
        minPriceCents = a * 100
        maxPriceCents = b * 100
        return ' '
      }
      return full
    }
  )

  // Under / below / <= / < price
  rest = rest.replace(
    /(?:^|\s)(?:under|below|max|<=|<)\s*\$?(\d{1,5})(?=\s|$)/gi,
    (_, num) => {
      maxPriceCents = Number.parseInt(num, 10) * 100
      return ' '
    }
  )

  // Over / above / >= / > price
  rest = rest.replace(
    /(?:^|\s)(?:over|above|min|>=|>)\s*\$?(\d{1,5})(?=\s|$)/gi,
    (_, num) => {
      minPriceCents = Number.parseInt(num, 10) * 100
      return ' '
    }
  )

  rest = rest.replace(/(?:^|\s)(?:on\s+sale|sale)(?=\s|$)/gi, () => {
    onSaleOnly = true
    return ' '
  })

  // In stock intent
  rest = rest.replace(/(?:^|\s)(?:in\s+stock|instock|available)(?=\s|$)/gi, () => {
    inStockOnly = true
    return ' '
  })

  const rawTokens = rest
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  const tokens: string[] = []
  const hasMultipleTokens =
    rawTokens.length > 1 || maxPriceCents !== null || minPriceCents !== null

  for (const tok of rawTokens) {
    // 1. Bra size token (e.g. "32c", "34dd")
    if (/^(?:3[02468]|40)(?:a{1,2}|b|c|d{1,3}|e|f|g|h)$/i.test(tok)) {
      const p = parseSize(tok)
      if (p.family && p.canonicalSizes.length) {
        sizeKeys.push(sizeKey(p.family, p.canonicalSizes[0]))
        continue
      }
    }

    // 2. Unambiguous alpha size tokens (or standalone s/m/l/os when combined with other words)
    if (
      EXPLICIT_QUERY_ALPHA.has(tok) ||
      (hasMultipleTokens &&
        (tok === 's' || tok === 'm' || tok === 'l' || tok === 'os'))
    ) {
      const p = parseSize(tok)
      if (p.family && p.canonicalSizes.length) {
        for (const c of p.canonicalSizes) {
          sizeKeys.push(sizeKey(p.family, c))
        }
        continue
      }
    }

    // 3. Canonical category shortcut (broad words like "dress", "shoes", "bags")
    const cat = QUERY_CATEGORY_WORDS[tok]
    if (cat) {
      if (!categories.includes(cat)) categories.push(cat)
      continue
    }

    // 4. Strict pure-color keyword only (never steals fabric/motif words)
    const color = STRICT_QUERY_COLORS[tok]
    if (color) {
      if (!colors.includes(color)) colors.push(color)
      continue
    }

    tokens.push(tok)
  }

  return {
    raw,
    minPriceCents,
    maxPriceCents,
    inStockOnly,
    onSaleOnly,
    sizeKeys: [...new Set(sizeKeys)],
    colors,
    categories,
    tokens
  }
}

export interface QueryParams {
  sort: SortId
  search: string
  facets: Record<string, string[]>
  mySizesActive: boolean
  mySizeKeys: string[]
  includeEquivalents: boolean
  includeUnknownSizes: boolean
  /** When she was last here; anything listed after it is new to her. */
  lastSeenSec?: number | null
}

export interface QueryResult {
  indices: Int32Array
  totalCount: number
  facets: FacetGroup[]
  parsedQuery: ParsedQuery
  /** The search with its typos fixed, when it had any. */
  corrected: string | null
}

const variantMatches = (
  index: CatalogIndex,
  i: number,
  sizeSet: Set<string> | null,
  colorMask: number,
  inStockOnly: boolean,
  includeUnknownSizes: boolean
): boolean => {
  const p = index.items[i].product

  // Fast path: no variant-level constraints active
  if (!sizeSet && !colorMask && !inStockOnly) return true

  // Fast path: only in-stock
  if (inStockOnly && !sizeSet && !colorMask) {
    return index.available[i] === 1
  }

  // Fast path: color (+ optional in-stock) without size filter -> O(1) bitmask check
  if (!sizeSet && colorMask) {
    const mask = inStockOnly ? index.availColorMask[i] : index.allColorMask[i]
    return (mask & colorMask) !== 0
  }

  // Handle stores without catalog sizes when size filter is active
  if (sizeSet && !p.sizesKnown) {
    if (!includeUnknownSizes) return false
    if (inStockOnly && index.available[i] === 0) return false
    if (colorMask) {
      const mask = inStockOnly ? index.availColorMask[i] : index.allColorMask[i]
      return (mask & colorMask) !== 0
    }
    return true
  }

  // Variant-coupled evaluation: at least one variant must satisfy ALL active constraints together.
  const variants = p.variants
  for (let k = 0; k < variants.length; k++) {
    const v = variants[k]
    if (inStockOnly && !v.available) continue

    if (colorMask) {
      const vc = resolveVariantColor(v.colorFamily, p.colorFamily)
      if ((colorBit(vc) & colorMask) === 0) continue
    }

    if (sizeSet) {
      if (!v.sizeFamily || !v.canonicalSizes.length) continue
      let hit = false
      for (let s = 0; s < v.canonicalSizes.length; s++) {
        if (sizeSet.has(sizeKey(v.sizeFamily, v.canonicalSizes[s]))) {
          hit = true
          break
        }
      }
      if (!hit) continue
    }

    return true
  }

  return false
}

/**
 * Execute variant-coupled filtering, smart search, sorting, and single-pass
 * cross-facet counting in <5ms for 5,000+ products.
 */
export const queryCatalogIndex = (
  index: CatalogIndex,
  params: QueryParams
): QueryResult => {
  // With no products in yet, every word would look like a typo.
  const read =
    params.search && index.items.length
      ? readSearch(params.search, lexiconOf(index), KNOWN_WORDS)
      : { text: params.search, corrected: false }
  const parsedQuery = parseSmartQuery(read.text)
  const order = index.orders[params.sort] ?? index.orders.newest
  const n = index.items.length

  // Build active filter sets (combining sidebar facets + My Sizes + smart search)
  const selectedCategories = new Set<CanonicalCategory>(
    (params.facets.category ?? []) as CanonicalCategory[]
  )
  for (const c of parsedQuery.categories) selectedCategories.add(c)

  const selectedColors = new Set<CanonicalColor>(
    (params.facets.color ?? []) as CanonicalColor[]
  )
  for (const c of parsedQuery.colors) selectedColors.add(c)

  let activeColorMask = 0
  for (const c of selectedColors) {
    activeColorMask |= colorBit(c)
  }

  const selectedPrices = new Set<string>(params.facets.price ?? [])

  const inStockOnly =
    (params.facets.availability ?? []).includes('in_stock') ||
    parsedQuery.inStockOnly

  const lastSeenSec = params.lastSeenSec ?? null
  const saleOnly =
    (params.facets.availability ?? []).includes('on_sale') ||
    parsedQuery.onSaleOnly
  const unseenOnly =
    lastSeenSec !== null &&
    (params.facets.availability ?? []).includes('unseen')

  const rawSelectedSizes = new Set<string>(params.facets.size ?? [])
  if (params.mySizesActive) {
    for (const k of params.mySizeKeys) rawSelectedSizes.add(k)
  }
  for (const k of parsedQuery.sizeKeys) rawSelectedSizes.add(k)

  const effectiveSizeSet =
    rawSelectedSizes.size > 0
      ? params.includeEquivalents
        ? expandEquivalentSizes(rawSelectedSizes)
        : rawSelectedSizes
      : null

  const activeCategorySet =
    selectedCategories.size > 0 ? selectedCategories : null
  const activePriceSet = selectedPrices.size > 0 ? selectedPrices : null

  // Single-pass cross-facet counters
  let inStockCount = 0
  let saleCount = 0
  let unseenCount = 0
  const priceCounts = new Int32Array(PRICE_BUCKETS.length)
  const catCounts = new Int32Array(CANONICAL_CATEGORIES.length)
  const colorCounts = new Int32Array(CANONICAL_COLORS.length)
  const sizeCounts = new Map<string, number>()

  const matchedIndices: number[] = []

  const minQPrice = parsedQuery.minPriceCents
  const maxQPrice = parsedQuery.maxPriceCents
  const tests = parsedQuery.tokens.map(wordTest)
  const seenSizeKeys = new Set<string>()

  for (let pos = 0; pos < n; pos++) {
    const i = order[pos]
    const item = index.items[i]
    const p = item.product

    if (minQPrice !== null && p.priceCents < minQPrice) continue
    if (maxQPrice !== null && (p.priceCents <= 0 || p.priceCents > maxQPrice)) {
      continue
    }
    if (!tests.every(test => test(p.searchHay))) continue

    const passCategory =
      !activeCategorySet ||
      (p.category !== null && activeCategorySet.has(p.category))

    const passPrice =
      !activePriceSet ||
      activePriceSet.has(PRICE_BUCKETS[item.priceBucketIdx].id)

    const passVariantAll = variantMatches(
      index,
      i,
      effectiveSizeSet,
      activeColorMask,
      inStockOnly,
      params.includeUnknownSizes
    )

    const onSale = p.compareAtCents !== null
    const unseen = lastSeenSec !== null && p.arrivedSec > lastSeenSec

    if (passCategory && passPrice && passVariantAll) {
      if (onSale && (unseen || !unseenOnly)) saleCount++
      if (unseen && (onSale || !saleOnly)) unseenCount++
    }

    if ((saleOnly && !onSale) || (unseenOnly && !unseen)) continue

    if (passCategory && passPrice && passVariantAll) {
      matchedIndices.push(i)
    }

    // Availability facet count (lift availability)
    if (
      passCategory &&
      passPrice &&
      variantMatches(
        index,
        i,
        effectiveSizeSet,
        activeColorMask,
        false,
        params.includeUnknownSizes
      )
    ) {
      if (
        variantMatches(
          index,
          i,
          effectiveSizeSet,
          activeColorMask,
          true,
          params.includeUnknownSizes
        )
      ) {
        inStockCount++
      }
    }

    // Price facet count (lift price)
    if (passCategory && passVariantAll) {
      priceCounts[item.priceBucketIdx]++
    }

    // Category facet count (lift category)
    if (passPrice && passVariantAll) {
      const cIdx = index.categoryIdx[i]
      if (cIdx >= 0) catCounts[cIdx]++
    }

    // Color facet count (lift color, keep size & availability coupled per variant)
    if (passCategory && passPrice) {
      let mask = 0
      if (!effectiveSizeSet || !p.sizesKnown) {
        if (!effectiveSizeSet || params.includeUnknownSizes) {
          mask = inStockOnly ? index.availColorMask[i] : index.allColorMask[i]
        }
      } else {
        const variants = p.variants
        for (let k = 0; k < variants.length; k++) {
          const v = variants[k]
          if (inStockOnly && !v.available) continue
          if (!v.sizeFamily || !v.canonicalSizes.length) continue
          let sizeHit = false
          for (let s = 0; s < v.canonicalSizes.length; s++) {
            if (effectiveSizeSet.has(sizeKey(v.sizeFamily, v.canonicalSizes[s]))) {
              sizeHit = true
              break
            }
          }
          if (!sizeHit) continue
          mask |= colorBit(resolveVariantColor(v.colorFamily, p.colorFamily))
        }
      }

      if (mask) {
        for (let c = 0; c < CANONICAL_COLORS.length; c++) {
          if (mask & (1 << c)) colorCounts[c]++
        }
      }
    }

    // Size facet count (lift size, keep color & availability coupled per variant)
    if (passCategory && passPrice && p.sizesKnown) {
      seenSizeKeys.clear()
      const variants = p.variants
      for (let k = 0; k < variants.length; k++) {
        const v = variants[k]
        if (inStockOnly && !v.available) continue
        if (activeColorMask) {
          const vc = resolveVariantColor(v.colorFamily, p.colorFamily)
          if ((colorBit(vc) & activeColorMask) === 0) continue
        }
        if (!v.sizeFamily || v.sizeFamily === 'kids') continue
        for (let s = 0; s < v.canonicalSizes.length; s++) {
          seenSizeKeys.add(sizeKey(v.sizeFamily, v.canonicalSizes[s]))
        }
      }
      for (const k of seenSizeKeys) {
        sizeCounts.set(k, (sizeCounts.get(k) ?? 0) + 1)
      }
    }
  }

  const facets: FacetGroup[] = []

  facets.push({
    key: 'availability',
    label: 'Show only',
    values: [
      ...(lastSeenSec === null
        ? []
        : [
            {
              value: 'unseen',
              label: 'New since last time',
              count: unseenCount
            }
          ]),
      { value: 'on_sale', label: 'On sale', count: saleCount },
      { value: 'in_stock', label: 'In stock', count: inStockCount }
    ]
  })

  const catValues: FacetValue[] = []
  for (let i = 0; i < CANONICAL_CATEGORIES.length; i++) {
    const label = CANONICAL_CATEGORIES[i]
    const count = catCounts[i]
    if (count > 0 || selectedCategories.has(label)) {
      catValues.push({ value: label, label, count })
    }
  }
  if (catValues.length) {
    facets.push({ key: 'category', label: 'Category', values: catValues })
  }

  const byFamily = new Map<Exclude<SizeFamily, 'kids'>, Map<string, number>>()
  for (const [k, count] of sizeCounts) {
    const parsed = parseSizeKey(k)
    if (!parsed || parsed.family === 'kids') continue
    let famMap = byFamily.get(parsed.family)
    if (!famMap) {
      famMap = new Map()
      byFamily.set(parsed.family, famMap)
    }
    famMap.set(parsed.code, count)
  }
  for (const k of params.facets.size ?? []) {
    const parsed = parseSizeKey(k)
    if (!parsed || parsed.family === 'kids') continue
    let famMap = byFamily.get(parsed.family)
    if (!famMap) {
      famMap = new Map()
      byFamily.set(parsed.family, famMap)
    }
    if (!famMap.has(parsed.code)) famMap.set(parsed.code, 0)
  }

  for (const fam of SIZE_FAMILY_DISPLAY_ORDER) {
    const famMap = byFamily.get(fam)
    if (!famMap || famMap.size === 0) continue
    const codes = [...famMap.keys()].sort((a, b) =>
      compareCanonicalSizes(fam, a, b)
    )
    facets.push({
      key: 'size',
      family: fam,
      label: SIZE_FAMILY_LABELS[fam],
      values: codes.map(code => ({
        value: sizeKey(fam, code),
        label: code,
        count: famMap.get(code) ?? 0
      }))
    })
  }

  const colorValues: FacetValue[] = []
  for (let i = 0; i < CANONICAL_COLORS.length; i++) {
    const label = CANONICAL_COLORS[i]
    const count = colorCounts[i]
    if (count > 0 || selectedColors.has(label)) {
      colorValues.push({ value: label, label, count })
    }
  }
  if (colorValues.length) {
    facets.push({ key: 'color', label: 'Color', values: colorValues })
  }

  const priceValues: FacetValue[] = PRICE_BUCKETS.map((b, idx) => ({
    value: b.id,
    label: b.label,
    count: priceCounts[idx]
  })).filter(v => v.count > 0 || selectedPrices.has(v.value))

  if (priceValues.length) {
    facets.push({ key: 'price', label: 'Price', values: priceValues })
  }

  return {
    indices: Int32Array.from(matchedIndices),
    totalCount: matchedIndices.length,
    facets,
    parsedQuery,
    corrected: read.corrected ? read.text : null
  }
}
