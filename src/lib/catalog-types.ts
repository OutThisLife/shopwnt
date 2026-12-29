export type StoreKind =
  | 'shopify'
  | 'omighty'
  | 'woocommerce'
  | 'squarespace'
  | 'bigcartel'
  | 'universal'

export type SizeFamily =
  | 'alpha'
  | 'one_size'
  | 'dress_us'
  | 'waist'
  | 'bra'
  | 'shoe_us'
  | 'kids'

export type CanonicalCategory =
  | 'Tops'
  | 'Dresses'
  | 'Bottoms'
  | 'Outerwear'
  | 'Knitwear'
  | 'Sets'
  | 'Swim'
  | 'Intimates'
  | 'Shoes'
  | 'Bags'
  | 'Accessories'

export type CanonicalColor =
  | 'Black'
  | 'White / Ivory'
  | 'Grey'
  | 'Beige / Cream'
  | 'Brown'
  | 'Pink'
  | 'Red'
  | 'Orange'
  | 'Yellow'
  | 'Green'
  | 'Blue'
  | 'Purple'
  | 'Metallic'
  | 'Multi / Print'

export interface CompactVariant {
  id: string
  label: string
  canonicalSizes: string[]
  sizeFamily: SizeFamily | null
  colorRaw?: string | null
  colorFamily?: CanonicalColor | null
  priceCents: number
  available: boolean
  cartUrl?: string
}

export interface CompactProduct {
  id: string
  storeId: string
  handle: string
  url: string
  title: string
  category: CanonicalCategory | null
  colorFamily: CanonicalColor | null
  priceCents: number
  compareAtCents: number | null
  currency: string
  available: boolean
  arrivedSec: number
  revisedSec: number
  images: string[]
  sizesKnown: boolean
  variants: CompactVariant[]
  searchHay: string
}

export interface StoreMeta {
  id: string
  name: string
  kind: StoreKind
  origin: string
}

export interface StoreCatalog {
  store: StoreMeta
  fetchedAt: number
  etag: string
  partial?: boolean
  items: CompactProduct[]
}
