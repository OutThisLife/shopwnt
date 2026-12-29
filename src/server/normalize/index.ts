import { createHash } from 'node:crypto'
import type { Product } from '~/../types'
import type {
  CanonicalColor,
  CompactProduct,
  CompactVariant,
  StoreCatalog,
  StoreMeta
} from '~/lib/catalog-types'
import { arrivedAt, revisedAt } from '~/lib/util'
import { enrichUntypedProducts } from './ai-enrich'
import {
  COLOR_OPTION_RE,
  SIZE_OPTION_RE,
  looksLikeSizeValues,
  parseSize
} from './sizes'
import {
  computeProductPriceCents,
  extractColorFromMetadata,
  isJunkProduct,
  normalizeCategory,
  normalizeColorText,
  priceToCents
} from './taxonomy'

const slotOf = (
  v: Product['variants'][number],
  idx: number
): string => {
  if (idx === 0) return `${v.option1 ?? ''}`.trim()
  if (idx === 1) return `${v.option2 ?? ''}`.trim()
  if (idx === 2) return `${v.option3 ?? ''}`.trim()
  return ''
}

const findOptionIndex = (
  options: Product['options'],
  re: RegExp
): number => (options ?? []).findIndex(o => re.test(`${o?.name ?? ''}`.trim()))

const normalizeSingleProduct = (
  p: Product,
  store: StoreMeta
): CompactProduct | null => {
  const rawVariants = p.variants ?? []
  const options = p.options ?? []

  const category = normalizeCategory(p.title, p.product_type, p.tags)

  let sizeIdx = findOptionIndex(options, SIZE_OPTION_RE)
  const colorIdx = findOptionIndex(options, COLOR_OPTION_RE)

  // Fallback: if a store didn't name its option "Size" (e.g. "Option" or "Title"),
  // detect whether option values actually look like sizes.
  if (sizeIdx < 0 && options.length > 0) {
    for (let i = 0; i < options.length; i++) {
      if (i === colorIdx) continue
      const vals = options[i]?.values ?? []
      if (looksLikeSizeValues(vals, { category, title: p.title })) {
        sizeIdx = i
        break
      }
    }
  }

  const siblingSizeLabels =
    sizeIdx >= 0
      ? rawVariants.map(v => slotOf(v, sizeIdx)).filter(Boolean)
      : []

  const fallbackColor = extractColorFromMetadata(p.title, p.tags)

  const variants: CompactVariant[] = rawVariants.map((v, idx) => {
    const rawSize = sizeIdx >= 0 ? slotOf(v, sizeIdx) : ''
    const rawColor = colorIdx >= 0 ? slotOf(v, colorIdx) || null : null

    const parsedSize = rawSize
      ? parseSize(rawSize, {
          category,
          title: p.title,
          siblingLabels: siblingSizeLabels
        })
      : { family: null, canonicalSizes: [] }

    // Keep unrecognized explicit variant colors as `null` instead of falling back
    // to product-level metadata color (prevents false matches in variant-coupled filtering).
    const variantColor =
      rawColor !== null ? normalizeColorText(rawColor) : fallbackColor

    const priceCents = priceToCents(v.price || p.price)
    const label = rawSize || v.title || 'Default'
    const idStr = String(v.id ?? `${p.id}-${idx}`)
    const isStandardShopify =
      store.kind === 'shopify' && /^\d+$/.test(idStr)
    const customCartUrl =
      v.cartUrl &&
      v.cartUrl !== p.url &&
      !(isStandardShopify && v.cartUrl === `${store.origin}/cart/${idStr}:1`)
        ? v.cartUrl
        : undefined

    const compactVariant: CompactVariant = {
      id: idStr,
      label,
      canonicalSizes: parsedSize.canonicalSizes,
      sizeFamily: parsedSize.family,
      colorFamily: variantColor,
      priceCents,
      available: !!v.available
    }
    if (rawColor) compactVariant.colorRaw = rawColor
    if (customCartUrl) compactVariant.cartUrl = customCartUrl

    return compactVariant
  })

  const anyAvailable = variants.some(v => v.available)
  const priceCents = computeProductPriceCents(variants, p.price)

  if (isJunkProduct(p, priceCents, anyAvailable)) {
    return null
  }

  let compareAtCents: number | null = null
  for (const v of rawVariants) {
    const c = priceToCents(v.compare_at_price)
    if (c > priceCents && (compareAtCents === null || c < compareAtCents)) {
      compareAtCents = c
    }
  }

  const sizesKnown =
    sizeIdx >= 0 && variants.some(v => v.canonicalSizes.length > 0)

  // Pick primary product colorFamily: first available variant color, else first variant color, else metadata color.
  let colorFamily: CanonicalColor | null = null
  for (const v of variants) {
    if (v.available && v.colorFamily) {
      colorFamily = v.colorFamily
      break
    }
  }
  if (!colorFamily) {
    colorFamily = variants.find(v => v.colorFamily)?.colorFamily ?? fallbackColor
  }

  // Strip redundant per-variant colorFamily ONLY when it actually equals
  // product.colorFamily. Leave explicit `null` intact when a variant has an
  // unrecognized raw color so client filtering never falsely inherits product.colorFamily.
  if (colorFamily) {
    for (const v of variants) {
      if (v.colorFamily === colorFamily) {
        delete v.colorFamily
      }
    }
  } else {
    for (const v of variants) {
      if (v.colorFamily === null) {
        delete v.colorFamily
      }
    }
  }

  const images = [...new Set((p.images ?? []).map(i => i.src).filter(Boolean))].slice(
    0,
    6
  )

  const arrivedSec = Math.floor(arrivedAt(p) / 1000)
  const revisedSec = Math.floor(revisedAt(p) / 1000)

  const colorWords = new Set<string>()
  if (colorFamily) colorWords.add(colorFamily.toLowerCase())
  for (const v of variants) {
    if (v.colorRaw) colorWords.add(v.colorRaw.toLowerCase())
    if (v.colorFamily) colorWords.add(v.colorFamily.toLowerCase())
  }

  const searchHay = [
    p.title,
    store.name,
    category ?? '',
    p.product_type ?? '',
    ...colorWords,
    ...(p.tags ?? []).slice(0, 12)
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

  return {
    id: String(p.id),
    storeId: store.id,
    handle: p.handle,
    url: p.url,
    title: p.title.trim(),
    category,
    colorFamily,
    priceCents,
    compareAtCents,
    currency: p.currency ?? 'USD',
    available: anyAvailable,
    arrivedSec,
    revisedSec,
    images,
    sizesKnown,
    variants,
    searchHay
  }
}

export const buildCatalogEtag = (
  store: StoreMeta,
  fetchedAt: number,
  items: CompactProduct[]
): string => {
  const hash = createHash('sha256')
  hash.update(`${store.id}|${store.name}|${store.kind}|${fetchedAt}|${items.length}`)
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    let availMask = 0
    for (let j = 0; j < it.variants.length; j++) {
      if (it.variants[j].available) availMask = (availMask + (j + 1) * 31) | 0
    }
    hash.update(
      `|${it.id}:${it.priceCents}:${it.available ? 1 : 0}:${it.revisedSec}:${it.variants.length}:${availMask}`
    )
  }
  return `"${hash.digest('base64url').slice(0, 18)}"`
}

export const normalizeCatalog = async (
  rawProducts: Product[],
  store: StoreMeta,
  fetchedAt: number
): Promise<StoreCatalog> => {
  const compact: CompactProduct[] = []
  for (const p of rawProducts) {
    const item = normalizeSingleProduct(p, store)
    if (item) compact.push(item)
  }

  const enriched = await enrichUntypedProducts(store.id, compact)
  const etag = buildCatalogEtag(store, fetchedAt, enriched)

  return {
    store,
    fetchedAt,
    etag,
    items: enriched
  }
}

export * from './sizes'
export * from './taxonomy'
