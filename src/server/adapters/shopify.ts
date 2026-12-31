import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import { unstable_cache } from 'next/cache'
import { after } from 'next/server'
import type { Product as IProduct } from '~/../types'
import { isShopifySlug, storeHost } from '~/lib/store-id'
import { JSON_HEADERS, safeFetch, type CatalogSnapshot } from './types'

const PER_PAGE = 250
const MAX_PAGES = 20
/** Pages fetched concurrently once page 1 proves there's more. */
const BATCH = 5

const compress = promisify(gzip)
const decompress = promisify(gunzip)

const SHOP_RE = /([a-z0-9][a-z0-9-]*)\.myshopify\.com/i

/** Build a Shopify storefront URL for either a bare slug or a custom-domain store. */
export const shopifyUrl = (storeId: string, path: string): string => {
  const base = isShopifySlug(storeId)
    ? `https://${storeId.trim().toLowerCase()}.myshopify.com`
    : `https://${storeHost(storeId)}`

  return new URL(path, base).toString()
}

/**
 * Strip bloated Shopify payload fields (body_html, weights, barcodes, SKUs,
 * variant timestamps, image dimensions) BEFORE gzipping into `unstable_cache`
 * (~80% cache size reduction). Preserves real numeric variant IDs as strings.
 */
const stripShopifyProduct = (raw: any): IProduct => ({
  id: String(raw.id ?? ''),
  vendor: '',
  handle: String(raw.handle ?? ''),
  url: '',
  title: String(raw.title ?? ''),
  body_html: '',
  product_type: String(raw.product_type ?? ''),
  tags: Array.isArray(raw.tags)
    ? raw.tags.map((t: unknown) => String(t))
    : typeof raw.tags === 'string'
      ? raw.tags
          .split(',')
          .map((t: string) => t.trim())
          .filter(Boolean)
      : [],
  created_at: raw.created_at ?? null,
  published_at: raw.published_at ?? null,
  // products.json stamps `updated_at` with the request time, so it means nothing.
  updated_at: null,
  images: (Array.isArray(raw.images) ? raw.images : [])
    .slice(0, 6)
    .map((img: any) => ({ src: String(img?.src ?? '') }))
    .filter((img: { src: string }) => !!img.src) as IProduct['images'],
  options: (Array.isArray(raw.options) ? raw.options : []).map((opt: any) => ({
    name: String(opt?.name ?? ''),
    position: Number(opt?.position ?? 0),
    values: Array.isArray(opt?.values)
      ? opt.values.map((v: unknown) => String(v))
      : []
  })),
  variants: (Array.isArray(raw.variants) ? raw.variants : []).map((v: any) => ({
    id: String(v?.id ?? ''),
    title: String(v?.title ?? 'Default'),
    price: String(v?.price ?? '0.00'),
    compare_at_price: String(v?.compare_at_price ?? ''),
    available: !!v?.available,
    option1: v?.option1 != null ? String(v.option1) : '',
    option2: v?.option2 != null ? String(v.option2) : undefined,
    option3: v?.option3 != null ? String(v.option3) : undefined
  })) as IProduct['variants']
})

const cachedShopifyPage = unstable_cache(
  async (storeId: string, n: number) => {
    const u = new URL(shopifyUrl(storeId, 'products.json'))

    u.searchParams.set('limit', `${PER_PAGE}`)
    u.searchParams.set('page', `${n}`)

    const res = await safeFetch(u.toString(), {
      headers: JSON_HEADERS,
      timeoutMs: 10_000
    })

    // A removed store is empty; throttling and failed later pages aren't.
    if (n === 1 && (res.status === 404 || res.status === 410)) {
      return { at: Date.now(), body: (await compress('[]')).toString('base64') }
    }

    if (!res.ok) {
      throw new Error(`Could not read catalog ${storeId} (HTTP ${res.status})`)
    }

    const { products } = (await res.json()) as { products?: unknown[] }

    if (!Array.isArray(products)) {
      throw new Error(`Invalid catalog response from ${storeId}`)
    }

    const stripped = products.map(stripShopifyProduct)

    return {
      at: Date.now(),
      body: (await compress(JSON.stringify(stripped))).toString('base64')
    }
  },
  ['shopify-catalog-page-v4'],
  { revalidate: 300 }
)

const page = async (storeId: string, n: number): Promise<CatalogSnapshot> => {
  const { at, body } = await cachedShopifyPage(storeId, n)

  return {
    at,
    items: JSON.parse(
      (await decompress(Buffer.from(body, 'base64'))).toString()
    )
  }
}

/**
 * products.json only supports limit/page, so the whole catalog has to be
 * walked. Page 1 goes alone — most stores fit in it, and one request is the
 * floor — then the rest go in concurrent batches instead of single file.
 */
export const fetchShopifyCatalog = async (
  storeId: string
): Promise<CatalogSnapshot> => {
  const items: IProduct[] = []
  let oldest = Infinity

  for (let at = 1; at <= MAX_PAGES;) {
    const size = at === 1 ? 1 : Math.min(BATCH, MAX_PAGES - at + 1)
    const pages = Array.from({ length: size }, (_, n) =>
      page(storeId, at + n).then(
        catalog => ({ catalog, error: null }),
        (error: unknown) => ({ catalog: null, error })
      )
    )

    try {
      after(async () => {
        await Promise.all(pages)
      })
    } catch {
      // Outside a Next request scope (e.g. scripts/tests), skip deferred wait.
    }

    let complete = false

    for (const pending of pages) {
      const result = await pending

      if (!result.catalog) {
        throw result.error
      }

      oldest = Math.min(oldest, result.catalog.at)
      items.push(...result.catalog.items)

      if (result.catalog.items.length < PER_PAGE) {
        complete = true
        break
      }
    }

    if (complete) {
      break
    }

    at += size
  }

  const origin = isShopifySlug(storeId)
    ? `https://${storeId.trim().toLowerCase()}.myshopify.com`
    : `https://${storeHost(storeId)}`

  return {
    at: Number.isFinite(oldest) ? oldest : Date.now(),
    items: items
      .filter(i => i?.variants?.length)
      .map(i => ({
        ...i,
        vendor: storeId,
        storeKind: 'shopify' as const,
        storeOrigin: origin,
        currency: 'USD',
        url: `${origin}/products/${i.handle}`,
        variants: i.variants.map(v => {
          const vid = String(v.id ?? '')

          return {
            ...v,
            id: vid,
            cartUrl: vid ? `${origin}/cart/${vid}:1` : undefined
          }
        })
      }))
  }
}

export const fetchShopifyMetaName = async (
  storeId: string
): Promise<string | null> => {
  try {
    const res = await safeFetch(shopifyUrl(storeId, 'meta.json'), {
      headers: JSON_HEADERS,
      timeoutMs: 6_000,
      retries: 0
    })

    if (!res.ok) {
      return null
    }

    const meta = (await res.json().catch(() => null)) as {
      name?: string
    } | null

    return meta?.name?.trim() || null
  } catch {
    return null
  }
}

export const checkShopifyProductsEndpoint = async (
  originOrSlug: string
): Promise<{ ok: boolean; count: number }> => {
  try {
    const url = isShopifySlug(originOrSlug)
      ? `https://${originOrSlug}.myshopify.com/products.json?limit=1`
      : `${originOrSlug.replace(/\/+$/, '')}/products.json?limit=1`

    const res = await safeFetch(url, {
      headers: JSON_HEADERS,
      timeoutMs: 6_000,
      retries: 0
    })

    if (!res.ok) {
      return { ok: false, count: 0 }
    }

    const json = (await res.json().catch(() => null)) as {
      products?: unknown[]
    } | null

    return Array.isArray(json?.products)
      ? { ok: true, count: json.products.length }
      : { ok: false, count: 0 }
  } catch {
    return { ok: false, count: 0 }
  }
}

/**
 * Detect whether a domain or HTML page belongs to a Shopify store.
 * Prefers the canonical `.myshopify.com` slug when its public `products.json`
 * responds, falling back to the custom domain when `.myshopify.com` is hidden.
 */
export const detectShopify = async (
  origin: string,
  html?: string
): Promise<{ slug: string; name: string | null } | null> => {
  const fromHtml = html
    ? (SHOP_RE.exec(html)?.[1]?.toLowerCase() ?? null)
    : null

  if (fromHtml) {
    const slugProbe = await checkShopifyProductsEndpoint(fromHtml)

    if (slugProbe.ok) {
      return {
        slug: fromHtml,
        name: await fetchShopifyMetaName(fromHtml)
      }
    }
  }

  const domainProbe = await checkShopifyProductsEndpoint(origin)

  if (domainProbe.ok) {
    const host = storeHost(origin)

    return {
      slug: host,
      name: await fetchShopifyMetaName(host)
    }
  }

  return null
}
