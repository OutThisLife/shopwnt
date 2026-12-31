import type { StoreKind } from '~/lib/catalog-types'

export interface Variant {
  available: boolean
  barcode?: any
  cartUrl?: string
  compare_at_price: string
  created_at: Date
  featured_image?: any
  grams: number
  id: string
  image_id?: any
  inventory_management: string
  inventory_quantity: number
  old_inventory_quantity: number
  option1: string
  option2?: any
  option3?: any
  position: number
  price: string
  product_id: any
  requires_shipping: boolean
  sku: string
  taxable: true | boolean
  title: string
  updated_at: Date
  weight_unit: string
  weight: number
}

export interface Image {
  id: string
  created_at: Date
  position: number
  updated_at: Date
  product_id: any
  variant_ids: any[]
  src: string
  width: number
  height: number
}

export interface Option {
  name: string
  position: number
  values: string[]
}

export interface SizePill {
  label: string
  available: boolean
  cartUrl?: string | null
}

export interface Product {
  availability?: Variant
  body_html: string
  created_at: Date
  currency?: string
  handle: string
  url: string
  id: string
  images: Image[]
  options: Option[]
  price?: string
  product_type: string
  published_at: Date
  sizes?: SizePill[]
  storeKind?: StoreKind
  storeOrigin?: string
  tags: string[]
  title: string
  updated_at: Date | null
  variants: Variant[]
  originalVariants?: Variant[]
  vendor: string
}
