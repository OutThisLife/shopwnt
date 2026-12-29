import type { NextApiRequest, NextApiResponse } from 'next'
import { parseStoreUrl } from '~/lib/store-id'
import {
  inspectOmightyProduct,
  isOmightyStore
} from '~/server/adapters/omighty'
import { HTML_HEADERS, JSON_HEADERS, safeFetch } from '~/server/adapters/types'
import { inspectUniversalProduct } from '~/server/adapters/universal'

export interface InspectVariant {
  id: number
  title: string
  price: number
  available: boolean
  availableCount: number | null
  inventoryQuantity: number | null
  usWarehouse: boolean | null
  hidden: boolean
  cartUrl: string
}

export interface InspectResult {
  origin: string
  handle: string
  title: string
  productUrl: string
  variants: InspectVariant[]
}

// Each lookup costs the store up to two requests, and they rate-limit aggressively.
const TTL = 60_000
const MAX_CACHE = 256
const cache = new Map<string, { at: number; data: InspectResult }>()

const setCache = (key: string, data: InspectResult) => {
  cache.delete(key)
  cache.set(key, { at: Date.now(), data })
  if (cache.size > MAX_CACHE) {
    cache.delete(cache.keys().next().value!)
  }
}

const normalizeInspectCacheKey = (parsed: URL): string => {
  // Strip tracking/variant query params for Shopify & O-Mighty product URLs.
  if (
    isOmightyStore(parsed.hostname) ||
    /^\/products\/[^/?#]+/i.test(parsed.pathname)
  ) {
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`
  }
  return parsed.toString()
}

const parseShopifyTarget = (raw: string) => {
  const s = raw.trim().replace(/^(https?:\/\/|\/\/)/, '')
  const m = /^([^/\s]+)\/products\/([^/?#\s]+)/.exec(s.split('?')[0])

  return m ? { origin: `https://${m[1]}`, handle: m[2] } : null
}

/**
 * Some themes wrap Shopify's own availability with their own fulfilment logic
 * (e.g. per-warehouse `available_count`) and hide variants Shopify still
 * considers buyable. Those fields only exist in the product page markup, so
 * scrape them per variant id when present.
 */
interface ThemeCounter {
  availableCount: number
  inventoryQuantity: number | null
  usWarehouse: boolean | null
}

const themeCounters = (html: string) => {
  const out = new Map<string, ThemeCounter>()

  const hits: { id: string; at: number }[] = []
  const re = /"id":(\d{10,})/g
  let m: RegExpExecArray | null

  while ((m = re.exec(html))) {
    hits.push({ id: m[1], at: m.index })
  }

  hits.forEach(({ id, at }, i) => {
    const window = html.slice(at, hits[i + 1]?.at ?? at + 2000)
    const count = /"available_count":\s*(-?\d+)/.exec(window)

    if (!count) {
      return
    }

    const inv = /"inventory_quantity":\s*(-?\d+)/.exec(window)
    const us = /"is_us_warehouse":\s*(true|false)/.exec(window)

    out.set(id, {
      availableCount: Number(count[1]),
      inventoryQuantity: inv ? Number(inv[1]) : null,
      usWarehouse: us ? us[1] === 'true' : null
    })
  })

  return out
}

const tryInspectShopify = async (
  raw: string
): Promise<{ data?: InspectResult; rateLimited?: boolean } | null> => {
  const target = parseShopifyTarget(raw)

  if (!target) {
    return null
  }

  const { origin, handle } = target
  const productUrl = `${origin}/products/${handle}`

  let product: {
    title?: string
    variants?: {
      id: number
      title: string
      price: number
      available: boolean
    }[]
  }

  try {
    const r = await safeFetch(`${productUrl}.js`, {
      headers: JSON_HEADERS,
      timeoutMs: 8_000,
      retries: 0
    })

    if (r.status === 429) {
      return { rateLimited: true }
    }

    if (!r.ok) {
      return null
    }

    product = await r.json()
  } catch {
    return null
  }

  if (!product?.variants?.length) {
    return null
  }

  let counters = new Map<string, ThemeCounter>()

  try {
    const r = await safeFetch(productUrl, {
      headers: HTML_HEADERS,
      timeoutMs: 8_000,
      retries: 0
    })

    if (r.ok) {
      counters = themeCounters(await r.text())
    }
  } catch {
    // Fall back to Shopify's own availability.
  }

  const variants: InspectVariant[] = product.variants.map(v => {
    const extra = counters.get(`${v.id}`)
    const availableCount = extra?.availableCount ?? null

    return {
      id: v.id,
      title: v.title,
      price: v.price,
      available: v.available,
      availableCount,
      inventoryQuantity: extra?.inventoryQuantity ?? null,
      usWarehouse: extra?.usWarehouse ?? null,
      hidden: v.available && availableCount === 0,
      cartUrl: `${origin}/cart/${v.id}:1`
    }
  })

  return {
    data: {
      origin,
      handle,
      title: product.title ?? handle,
      productUrl,
      variants
    }
  }
}

const handler = async (
  req: NextApiRequest,
  res: NextApiResponse<InspectResult | { error: string }>
) => {
  const raw = String(req.query?.u ?? '').trim()
  const parsed = parseStoreUrl(raw)

  if (!parsed || parsed.pathname === '/') {
    return res.status(400).json({
      error: 'Paste a full product URL, e.g. store.com/products/handle'
    })
  }

  const canonical = parsed.toString()
  const cacheKey = normalizeInspectCacheKey(parsed)
  const hit = cache.get(cacheKey)

  const sendOk = (data: InspectResult) => {
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120')
    res.setHeader(
      'Vercel-CDN-Cache-Control',
      'public, s-maxage=60, stale-while-revalidate=300'
    )
    return res.status(200).json(data)
  }

  if (hit && Date.now() - hit.at < TTL) {
    return sendOk(hit.data)
  }

  // 1. O-Mighty product pages (e.g. o-mighty.com/products/NEW_PRODUCT/all/19854).
  if (isOmightyStore(parsed.hostname)) {
    try {
      const omighty = await inspectOmightyProduct(canonical)

      if (omighty) {
        setCache(cacheKey, omighty)

        return sendOk(omighty)
      }
    } catch {
      return res
        .status(502)
        .json({ error: "Couldn't reach O-Mighty right now." })
    }
  }

  // 2. Shopify product JSON + warehouse counters.
  const shopify = await tryInspectShopify(canonical)

  if (shopify?.rateLimited) {
    return res.status(429).json({
      error: 'That store is rate-limiting us. Wait a few seconds and retry.'
    })
  }

  if (shopify?.data) {
    setCache(cacheKey, shopify.data)

    return sendOk(shopify.data)
  }

  // 3. Universal product page fallback (JSON-LD offers or size <select>).
  try {
    const universal = await inspectUniversalProduct(canonical)

    if (universal) {
      setCache(cacheKey, universal)

      return sendOk(universal)
    }
  } catch {
    // Fall through to 502 below.
  }

  return res.status(502).json({
    error: "Couldn't read variants from that product URL."
  })
}

export default handler
