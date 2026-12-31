import type { InspectVariant } from '~/pages/api/inspect'
import { compareCanonicalSizes, parseSize } from '~/server/normalize/sizes'
import {
  makeCartKey,
  type AddToCartInput,
  type CartVariantOption
} from './cart-atoms'
import type { CompactProduct, StoreMeta } from './catalog-types'

export const isNamed = ({ label }: { label: string }): boolean =>
  !!label.trim() && !/^default( title)?$/i.test(label.trim())

/** Some stores write "l" and "32dd", which read as a stray line. */
const tidy = (label: string): string => {
  const text = label.trim()
  return text.length <= 4 ? text.toUpperCase() : text
}

/** Smallest first. Labels that aren't all one kind of size keep the store's order. */
const bySize = (
  options: CartVariantOption[],
  { category, title }: CompactProduct
): CartVariantOption[] => {
  const siblingLabels = options.map(o => o.label)
  const sized = options.map(option => {
    const { family, canonicalSizes } = parseSize(option.label, {
      category,
      title,
      siblingLabels
    })
    return { option, family, code: canonicalSizes[0] }
  })
  const family = sized[0]?.family

  if (!family || sized.some(s => s.family !== family || !s.code)) return options

  return sized
    .sort((a, b) => compareCanonicalSizes(family, a.code, b.code))
    .map(s => s.option)
}

/** One option per label; an available variant wins over a sold-out twin. */
export const catalogOptions = (
  product: CompactProduct,
  store: StoreMeta
): CartVariantOption[] => {
  const byLabel = new Map<string, CartVariantOption>()

  for (const v of product.variants) {
    const label = tidy(v.label)
    const seen = byLabel.get(label)

    if (seen && (seen.available || !v.available)) continue

    byLabel.set(label, {
      id: v.id,
      label,
      priceCents: v.priceCents || product.priceCents,
      available: v.available,
      cartUrl:
        v.cartUrl ??
        (store.kind === 'shopify' && /^\d+$/.test(v.id)
          ? `${store.origin}/cart/${v.id}:1`
          : product.url)
    })
  }

  return bySize([...byLabel.values()], product)
}

export const inspectOptions = (
  product: CompactProduct,
  variants: InspectVariant[]
): CartVariantOption[] =>
  bySize(
    variants.map(v => ({
      id: String(v.id),
      label: tidy(v.title),
      priceCents: v.price > 0 ? v.price : product.priceCents,
      available: v.available,
      cartUrl: v.cartUrl || product.url
    })),
    product
  )

/** Stands in when a store lists no variants at all. */
export const oneSize = (product: CompactProduct): CartVariantOption => ({
  id: product.variants[0]?.id ?? `${product.id}-default`,
  label: 'One Size',
  priceCents: product.priceCents,
  available: product.available,
  cartUrl: product.variants[0]?.cartUrl ?? product.url
})

export const toCartInput = (
  product: CompactProduct,
  store: StoreMeta,
  picked: CartVariantOption,
  options: CartVariantOption[]
): AddToCartInput => ({
  storeId: product.storeId,
  storeName: store.name,
  storeKind: store.kind,
  storeOrigin: store.origin,
  productId: product.id,
  handle: product.handle,
  title: product.title,
  url: product.url,
  image: product.images[0] ?? '',
  variantId: picked.id,
  sizeLabel: picked.label,
  priceCents: picked.priceCents,
  currency: product.currency,
  cartUrl: picked.cartUrl,
  availableVariants: options
})

export const optionKey = (
  product: CompactProduct,
  option: CartVariantOption
): string => makeCartKey(product.storeId, product.id, option.id)
