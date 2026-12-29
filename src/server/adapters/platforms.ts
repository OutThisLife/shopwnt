import type { Product as IProduct } from '~/../types'
import { isSameStoreSite, storeEntryUrl, storeOrigin } from '~/lib/store-id'
import { looksLikeSizeValues } from '~/server/normalize/sizes'
import {
  JSON_HEADERS,
  makeProduct,
  parsePrice,
  resolveAssetUrl,
  safeFetch
} from './types'

const WC_PER_PAGE = 100
const WC_MAX_PAGES = 15
const WC_BATCH_SIZE = 3
const WC_ENDPOINTS = [
  '/wp-json/wc/store/v1/products',
  '/wp-json/wc/store/products'
] as const

interface WcProduct {
  id?: number | string
  name?: string
  slug?: string
  permalink?: string
  description?: string
  short_description?: string
  is_in_stock?: boolean
  is_purchasable?: boolean
  prices?: {
    price?: string
    regular_price?: string
    sale_price?: string
    currency_code?: string
    currency_minor_unit?: number
  }
  images?: { src?: string }[]
  categories?: { name?: string }[]
  tags?: { name?: string }[]
  attributes?: {
    name?: string
    has_variations?: boolean
    terms?: { name?: string }[]
  }[]
  variations?: {
    id?: number | string
    attributes?: { name?: string; value?: string }[]
  }[]
}

const safeCodePoint = (raw: string, radix: number, fallback: string): string => {
  const cp = Number.parseInt(raw, radix)

  return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff
    ? String.fromCodePoint(cp)
    : fallback
}

const decodeEntities = (s: string): string =>
  s
    .replace(/&#(\d+);/g, (m, n) => safeCodePoint(n, 10, m))
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => safeCodePoint(h, 16, m))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")

const wcMoney = (raw: string | undefined, minorUnit = 2): string => {
  const n = Number(raw)

  if (!Number.isFinite(n)) {
    return '0.00'
  }

  return (n / 10 ** minorUnit).toFixed(2)
}

const mapWcProduct = (
  p: WcProduct,
  storeId: string,
  origin: string
): IProduct | null => {
  const title = decodeEntities(p.name ?? '').trim()
  const url = resolveAssetUrl(p.permalink, origin)

  if (!title || !url) {
    return null
  }

  const minor = p.prices?.currency_minor_unit ?? 2
  const price = wcMoney(p.prices?.price ?? p.prices?.regular_price, minor)
  const compareAt =
    p.prices?.regular_price && p.prices.regular_price !== p.prices.price
      ? wcMoney(p.prices.regular_price, minor)
      : ''

  const images = (p.images ?? [])
    .map(img => resolveAssetUrl(img.src, origin))
    .filter((src): src is string => !!src)

  if (!images.length) {
    return null
  }

  const rawAttrs = (p.attributes ?? [])
    .map(attr => ({
      name: decodeEntities(attr.name ?? '').trim(),
      hasVariations: attr.has_variations !== false,
      values: (attr.terms ?? [])
        .map(t => decodeEntities(t.name ?? '').trim())
        .filter(Boolean)
    }))
    .filter(o => o.name && o.values.length > 0)

  const variationAttrs = rawAttrs.filter(a => a.hasVariations)
  const optionList = (variationAttrs.length ? variationAttrs : rawAttrs).map(
    ({ name, values }) => ({ name, values })
  )

  const available = p.is_in_stock !== false && p.is_purchasable !== false
  const id = String(p.id ?? p.slug ?? url)

  const variants =
    p.variations && p.variations.length > 0
      ? p.variations.map((v, idx) => {
          const byName = new Map(
            (v.attributes ?? []).map(a => [
              decodeEntities(a.name ?? '')
                .trim()
                .toLowerCase(),
              decodeEntities(a.value ?? '').trim()
            ])
          )
          // Align option1/2/3 positionally with `optionList` without shifting left.
          const slots = optionList.map(
            opt => byName.get(opt.name.toLowerCase()) ?? ''
          )
          const label = slots.filter(Boolean).join(' / ') || 'Default'

          return {
            id: String(v.id ?? `${id}-${idx}`),
            title: label,
            price,
            compareAtPrice: compareAt,
            available,
            option1: slots[0] || 'Default',
            option2: slots[1] || undefined,
            option3: slots[2] || undefined,
            cartUrl: v.id ? `${origin}/?add-to-cart=${v.id}` : url
          }
        })
      : [
          {
            id: `${id}-default`,
            title: 'Default',
            price,
            compareAtPrice: compareAt,
            available,
            option1: 'Default',
            cartUrl: p.id ? `${origin}/?add-to-cart=${p.id}` : url
          }
        ]

  return makeProduct({
    id,
    vendor: storeId,
    handle: p.slug ?? id,
    title,
    url,
    price,
    currency: p.prices?.currency_code ?? 'USD',
    storeKind: 'woocommerce',
    storeOrigin: origin,
    images,
    productType: decodeEntities(p.categories?.[0]?.name ?? ''),
    tags: (p.tags ?? []).map(t => decodeEntities(t.name ?? '')).filter(Boolean),
    bodyHtml: p.short_description ?? p.description ?? '',
    available,
    options: optionList,
    variants
  })
}

export const tryFetchWooCommerce = async (
  storeId: string
): Promise<IProduct[] | null> => {
  const origin = storeOrigin(storeId)
  let activeEndpoint: string | null = null
  let firstRes: Response | null = null
  let firstRaw: WcProduct[] | null = null

  for (const endpoint of WC_ENDPOINTS) {
    try {
      const res = await safeFetch(
        `${origin}${endpoint}?per_page=${WC_PER_PAGE}&page=1`,
        {
          headers: JSON_HEADERS,
          timeoutMs: 8_000,
          retries: 0
        }
      )

      if (!res.ok || !res.headers.get('content-type')?.includes('json')) {
        continue
      }

      const data = (await res.json().catch(() => null)) as unknown

      if (Array.isArray(data) && data.length > 0) {
        activeEndpoint = endpoint
        firstRes = res
        firstRaw = data as WcProduct[]
        break
      }
    } catch {
      continue
    }
  }

  if (!activeEndpoint || !firstRes || !firstRaw) {
    return null
  }

  const pageUrl = (n: number) =>
    `${origin}${activeEndpoint}?per_page=${WC_PER_PAGE}&page=${n}`

  const totalPages = Math.min(
    Number(firstRes.headers.get('x-wp-totalpages')) || 1,
    WC_MAX_PAGES
  )

  const pages: WcProduct[][] = [firstRaw]

  if (totalPages > 1 && firstRaw.length >= WC_PER_PAGE) {
    const remaining = Array.from({ length: totalPages - 1 }, (_, i) => i + 2)

    for (let i = 0; i < remaining.length; i += WC_BATCH_SIZE) {
      const batch = remaining.slice(i, i + WC_BATCH_SIZE)
      const results = await Promise.all(
        batch.map(async n => {
          try {
            const res = await safeFetch(pageUrl(n), {
              headers: JSON_HEADERS,
              timeoutMs: 12_000,
              retries: 2
            })

            if (!res.ok) {
              return []
            }

            const data = (await res.json().catch(() => null)) as unknown

            return Array.isArray(data) ? (data as WcProduct[]) : []
          } catch {
            return []
          }
        })
      )

      pages.push(...results)
    }
  }

  const products = pages
    .flat()
    .map(p => mapWcProduct(p, storeId, origin))
    .filter((p): p is IProduct => p !== null)

  return products.length ? products : null
}

interface SquarespaceVariant {
  id?: string
  sku?: string
  priceMoney?: { value?: string; currency?: string }
  salePriceMoney?: { value?: string; currency?: string }
  onSale?: boolean
  qtyInStock?: number
  unlimited?: boolean
  attributes?: Record<string, string>
}

interface SquarespaceItem {
  id?: string
  urlId?: string
  fullUrl?: string
  title?: string
  assetUrl?: string
  items?: { assetUrl?: string }[]
  excerpt?: string
  categories?: string[]
  tags?: string[]
  publishOn?: number
  addedOn?: number
  updatedOn?: number
  variants?: SquarespaceVariant[]
  structuredContent?: {
    variants?: SquarespaceVariant[]
  }
}

interface SquarespaceResponse {
  website?: { siteTitle?: string }
  items?: SquarespaceItem[]
  collection?: { title?: string }
}

export const tryFetchSquarespace = async (
  storeId: string
): Promise<{ items: IProduct[]; siteName: string | null } | null> => {
  const entry = storeEntryUrl(storeId)
  const origin = storeOrigin(storeId)
  const url = new URL(entry)

  url.searchParams.set('format', 'json')

  let res: Response

  try {
    res = await safeFetch(url.toString(), {
      headers: JSON_HEADERS,
      timeoutMs: 7_000,
      retries: 0
    })
  } catch {
    return null
  }

  if (!res.ok || !res.headers.get('content-type')?.includes('json')) {
    return null
  }

  const json = (await res
    .json()
    .catch(() => null)) as SquarespaceResponse | null

  if (!Array.isArray(json?.items) || !json.items.length) {
    return null
  }

  const products: IProduct[] = []

  for (const item of json.items) {
    const rawVariants = item.variants ?? item.structuredContent?.variants ?? []

    if (!rawVariants.length) {
      continue
    }

    const title = (item.title ?? '').trim()
    const itemUrl = resolveAssetUrl(item.fullUrl ?? item.urlId, origin)

    if (!title || !itemUrl || !isSameStoreSite(itemUrl, origin)) {
      continue
    }

    const images = [
      resolveAssetUrl(item.assetUrl, origin),
      ...(item.items ?? []).map(i => resolveAssetUrl(i.assetUrl, origin))
    ].filter((s): s is string => !!s)

    if (!images.length) {
      continue
    }

    const attrNames = new Set<string>()

    for (const v of rawVariants) {
      Object.keys(v.attributes ?? {}).forEach(k => attrNames.add(k))
    }

    const optionList = [...attrNames].map(name => ({
      name,
      values: rawVariants.map(v => v.attributes?.[name] ?? '').filter(Boolean)
    }))

    const id = String(item.id ?? item.urlId ?? itemUrl)
    const variants = rawVariants.map((v, idx) => {
      const attrs = [...attrNames].map(k => v.attributes?.[k] ?? '')
      const priceStr = v.onSale
        ? (v.salePriceMoney?.value ?? v.priceMoney?.value ?? '0')
        : (v.priceMoney?.value ?? '0')
      const available =
        v.unlimited === true || v.qtyInStock === undefined || v.qtyInStock > 0

      return {
        id: String(v.id ?? v.sku ?? `${id}-${idx}`),
        title: attrs.filter(Boolean).join(' / ') || 'Default',
        price: parsePrice(priceStr),
        compareAtPrice: v.onSale ? parsePrice(v.priceMoney?.value) : '',
        available,
        option1: attrs[0] || 'Default',
        option2: attrs[1] || undefined,
        option3: attrs[2] || undefined,
        cartUrl: itemUrl
      }
    })

    const createdAt = item.publishOn ?? item.addedOn ?? null
    const updatedAt = item.updatedOn ?? createdAt

    const sqCurrency =
      rawVariants[0]?.salePriceMoney?.currency ??
      rawVariants[0]?.priceMoney?.currency ??
      'USD'

    products.push(
      makeProduct({
        id,
        vendor: storeId,
        handle: item.urlId ?? id,
        title,
        url: itemUrl,
        price: variants[0]?.price ?? '0.00',
        currency: sqCurrency,
        storeKind: 'squarespace',
        storeOrigin: origin,
        images,
        productType: item.categories?.[0] ?? '',
        tags: item.tags ?? [],
        bodyHtml: item.excerpt ?? '',
        createdAt: createdAt ? new Date(createdAt) : null,
        updatedAt: updatedAt ? new Date(updatedAt) : null,
        options: optionList,
        variants
      })
    )
  }

  if (!products.length) {
    return null
  }

  return {
    items: products,
    siteName: json.website?.siteTitle?.trim() || null
  }
}

interface BigCartelProduct {
  id?: number | string
  name?: string
  permalink?: string
  url?: string
  price?: number | string
  status?: string
  description?: string
  created_at?: string
  images?: { url?: string }[]
  categories?: { name?: string }[]
  options?: {
    id?: number | string
    name?: string
    price?: number | string
    sold_out?: boolean
  }[]
}

export const tryFetchBigCartel = async (
  storeId: string,
  subdomainHint?: string
): Promise<IProduct[] | null> => {
  const origin = storeOrigin(storeId)
  const host = new URL(origin).hostname.toLowerCase()
  const subdomain =
    subdomainHint ??
    (host.endsWith('.bigcartel.com')
      ? host.slice(0, -'.bigcartel.com'.length)
      : null)

  if (!subdomain || !/^[a-z0-9-]+$/i.test(subdomain)) {
    return null
  }

  let res: Response

  try {
    res = await safeFetch(
      `https://api.bigcartel.com/v1/accounts/${subdomain}/products?limit=250`,
      {
        headers: JSON_HEADERS,
        timeoutMs: 7_000,
        retries: 0
      }
    )
  } catch {
    return null
  }

  if (!res.ok) {
    return null
  }

  const raw = (await res.json().catch(() => null)) as unknown

  if (!Array.isArray(raw) || !raw.length) {
    return null
  }

  const products: IProduct[] = []

  for (const p of raw as BigCartelProduct[]) {
    const title = (p.name ?? '').trim()
    const itemUrl =
      resolveAssetUrl(p.url, origin) ??
      (p.permalink ? `${origin}/product/${p.permalink}` : null)

    if (!title || !itemUrl) {
      continue
    }

    const images = (p.images ?? [])
      .map(i => resolveAssetUrl(i.url, origin))
      .filter((s): s is string => !!s)

    if (!images.length) {
      continue
    }

    const id = String(p.id ?? p.permalink ?? itemUrl)
    const soldOut = p.status === 'sold-out'
    const rawOpts = p.options ?? []
    const hasNamedOptions =
      rawOpts.length > 1 ||
      (rawOpts.length === 1 &&
        !/^default$/i.test((rawOpts[0].name ?? '').trim()))

    const optValues = rawOpts.map(o => (o.name ?? '').trim()).filter(Boolean)
    const isSizeOption = looksLikeSizeValues(optValues, {
      title,
      category: p.categories?.[0]?.name ?? ''
    })

    const options = hasNamedOptions
      ? [
          {
            name: isSizeOption ? 'Size' : 'Option',
            values: optValues
          }
        ]
      : []

    const variants = rawOpts.length
      ? rawOpts.map((o, idx) => ({
          id: String(o.id ?? `${id}-${idx}`),
          title: o.name ?? 'Default',
          price: parsePrice(o.price ?? p.price),
          available: !soldOut && !o.sold_out,
          option1: o.name ?? 'Default',
          cartUrl: itemUrl
        }))
      : undefined

    products.push(
      makeProduct({
        id,
        vendor: storeId,
        handle: p.permalink ?? id,
        title,
        url: itemUrl,
        price: parsePrice(p.price),
        currency: 'USD',
        storeKind: 'bigcartel',
        storeOrigin: origin,
        images,
        productType: p.categories?.[0]?.name ?? '',
        bodyHtml: p.description ?? '',
        available: !soldOut,
        createdAt: p.created_at ?? null,
        options,
        variants
      })
    )
  }

  return products.length ? products : null
}
