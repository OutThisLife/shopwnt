import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import * as cheerio from 'cheerio'
import { unstable_cache } from 'next/cache'
import type { Product as IProduct } from '~/../types'
import {
  isShopifySlug,
  isValidStoreId,
  normalizeStoreId,
  parseStoreUrl,
  storeDisplayLabel,
  storeEntryUrl,
  storeHost,
  storeOrigin
} from '~/lib/store-id'
import {
  fetchOmightyCatalog,
  isOmightyStore,
  normalizeOmightyStoreId,
  omightyName
} from './omighty'
import {
  tryFetchBigCartel,
  tryFetchSquarespace,
  tryFetchWooCommerce
} from './platforms'
import {
  checkShopifyProductsEndpoint,
  detectShopify,
  fetchShopifyCatalog,
  fetchShopifyMetaName
} from './shopify'
import {
  HTML_HEADERS,
  JSON_HEADERS,
  safeFetch,
  type CatalogSnapshot,
  type VerifiedStore
} from './types'
import { extractSiteName, fetchUniversalCatalog } from './universal'

const TTL = 5 * 60_000
const compress = promisify(gzip)
const decompress = promisify(gunzip)

const BIGCARTEL_RE =
  /(?:api|assets)\.bigcartel\.com\/(?:v1\/)?accounts\/([a-z0-9-]+)/i

/** Fetch any non-Shopify web store catalog through the platform + universal chain. */
const loadWebCatalog = async (storeId: string): Promise<IProduct[]> => {
  if (isOmightyStore(storeId)) {
    return fetchOmightyCatalog(storeId)
  }

  // Structured storefront APIs first.
  const [wc, sq, bc] = await Promise.all([
    tryFetchWooCommerce(storeId),
    tryFetchSquarespace(storeId),
    tryFetchBigCartel(storeId)
  ])

  if (wc?.length) {
    return wc
  }

  if (sq?.items.length) {
    return sq.items
  }

  if (bc?.length) {
    return bc
  }

  // Universal HTML / JSON-LD / Microdata / DOM grid extractor.
  const universal = await fetchUniversalCatalog(storeId, {
    allowDiscovery: !storeId.includes('/'),
    maxPages: 3
  })

  if (!universal.items.length) {
    throw new Error(`No products found at ${storeId}`)
  }

  return universal.items
}

const cachedWebCatalog = unstable_cache(
  async (storeId: string) => {
    const items = await loadWebCatalog(storeId)

    return {
      at: Date.now(),
      body: (await compress(JSON.stringify(items))).toString('base64')
    }
  },
  ['web-catalog-v1'],
  { revalidate: 300 }
)

const memCache = new Map<string, CatalogSnapshot & { cachedAt: number }>()
const inflight = new Map<string, Promise<IProduct[]>>()
const shopifyDomainHint = new Map<string, { at: number; isShopify: boolean }>()
const SWR_FLOOR_MS = 15_000
const HINT_TTL_MS = 30 * 60_000

/**
 * Fetch any store's normalized catalog (Shopify slug, O-Mighty, WooCommerce,
 * Squarespace, Big Cartel, or any generic web shop).
 * Reuses decoded snapshots on warm instances and deduplicates concurrent misses.
 */
export const fetchStoreCatalog = (rawId: string): Promise<IProduct[]> => {
  const storeId = normalizeStoreId(rawId)

  if (!storeId) {
    return Promise.resolve([])
  }

  const hit = memCache.get(storeId)
  const now = Date.now()

  // Reuse decoded catalogs within the stock TTL, and keep a brief warm floor
  // so stale-while-revalidate responses from Next's Data Cache don't re-gunzip
  // and re-parse on every concurrent hit.
  if (hit && (now - hit.at < TTL || now - hit.cachedAt < SWR_FLOOR_MS)) {
    return Promise.resolve(hit.items)
  }

  const going = inflight.get(storeId)

  if (going) {
    return going
  }

  const load = (async (): Promise<CatalogSnapshot> => {
    if (isShopifySlug(storeId)) {
      return fetchShopifyCatalog(storeId)
    }

    // Custom-domain Shopify stores use Shopify's per-page cache directly so
    // large catalogs stay under Next's 2 MB Data Cache limit and keep real TTLs.
    if (!isOmightyStore(storeId) && !storeId.includes('/')) {
      const hint = shopifyDomainHint.get(storeId)
      const isShopifyDomain =
        hint && Date.now() - hint.at < HINT_TTL_MS
          ? hint.isShopify
          : (await checkShopifyProductsEndpoint(storeOrigin(storeId))).ok

      if (!hint || Date.now() - hint.at >= HINT_TTL_MS) {
        shopifyDomainHint.set(storeId, {
          at: Date.now(),
          isShopify: isShopifyDomain
        })
      }

      if (isShopifyDomain) {
        return fetchShopifyCatalog(storeId)
      }
    }

    const { at, body } = await cachedWebCatalog(storeId)
    const items = JSON.parse(
      (await decompress(Buffer.from(body, 'base64'))).toString()
    ) as IProduct[]

    return { at, items }
  })()

  const next = load
    .then(snapshot => {
      memCache.delete(storeId)
      memCache.set(storeId, { ...snapshot, cachedAt: Date.now() })

      if (memCache.size > 24) {
        memCache.delete(memCache.keys().next().value!)
      }

      return snapshot.items
    })
    .finally(() => inflight.delete(storeId))

  inflight.set(storeId, next)

  return next
}

/**
 * Verify a pasted store domain or full URL, detecting the best adapter and
 * proving that real products can be extracted from it.
 */
export const verifyStore = async (
  raw: string
): Promise<VerifiedStore | { error: string; status: number }> => {
  const trimmed = raw.trim()

  // Bare Shopify slug pasted directly (e.g. `fleurdumal`).
  if (isShopifySlug(trimmed)) {
    const slug = trimmed.toLowerCase()
    const probe = await checkShopifyProductsEndpoint(slug)

    if (!probe.ok) {
      return {
        status: 422,
        error: `Couldn't find a store for “${slug}”. Try pasting the full domain or shop URL.`
      }
    }

    return {
      slug,
      name: (await fetchShopifyMetaName(slug)) ?? storeDisplayLabel(slug),
      kind: 'shopify',
      count: probe.count
    }
  }

  const parsed = parseStoreUrl(trimmed)

  if (!parsed) {
    return {
      status: 400,
      error:
        'Enter a valid store domain or URL (e.g. o-mighty.com/products/NEW_PRODUCT).'
    }
  }

  const host = parsed.hostname.toLowerCase()
  const origin = `${parsed.protocol}//${host}`
  const normalized = normalizeStoreId(parsed.toString())

  if (!normalized) {
    return { status: 400, error: 'Unsupported store URL.' }
  }

  // 1. First-class O-Mighty routing (supports bare domain, NEW_PRODUCT, or any category).
  if (isOmightyStore(normalized)) {
    const omightyId = normalizeOmightyStoreId(parsed.pathname)

    try {
      const items = await fetchOmightyCatalog(omightyId)

      if (items.length > 0) {
        return {
          slug: omightyId,
          name: omightyName(omightyId),
          kind: 'omighty',
          count: items.length
        }
      }
    } catch {
      return {
        status: 502,
        error: 'O-Mighty is temporarily unavailable. Retry in a moment.'
      }
    }
  }

  // 2. Fetch the target page HTML once (used for Shopify detection, Big Cartel hints, and universal parsing).
  let pageRes: Response | null = null
  let pageHtml = ''

  try {
    pageRes = await safeFetch(parsed.toString(), {
      headers: HTML_HEADERS,
      timeoutMs: 12_000,
      retries: 1
    })

    if (pageRes.status === 429) {
      return {
        status: 429,
        error: `${host} is rate-limiting us. Wait a few seconds and retry.`
      }
    }

    if (pageRes.ok) {
      pageHtml = await pageRes.text()
    }
  } catch {
    // Still let structured APIs (Shopify/WooCommerce/Big Cartel) try before failing.
  }

  // 3. Shopify detection (HTML `.myshopify.com` OR direct `/products.json`).
  const shopify = await detectShopify(origin, pageHtml)

  if (shopify) {
    return {
      slug: shopify.slug,
      name: shopify.name ?? storeDisplayLabel(shopify.slug),
      kind: 'shopify',
      count: 1
    }
  }

  // 4. Structured storefront APIs: WooCommerce, Squarespace, Big Cartel.
  const bcSubdomain = pageHtml ? BIGCARTEL_RE.exec(pageHtml)?.[1] : undefined

  const [wc, sq, bc] = await Promise.all([
    tryFetchWooCommerce(normalized),
    tryFetchSquarespace(normalized),
    tryFetchBigCartel(normalized, bcSubdomain)
  ])

  const htmlSiteName = pageHtml
    ? extractSiteName(cheerio.load(pageHtml), normalized)
    : storeDisplayLabel(normalized)

  if (wc?.length) {
    return {
      slug: host,
      name: htmlSiteName,
      kind: 'woocommerce',
      count: wc.length
    }
  }

  if (sq?.items.length) {
    return {
      slug: normalized,
      name: sq.siteName ?? htmlSiteName,
      kind: 'squarespace',
      count: sq.items.length
    }
  }

  if (bc?.length) {
    return {
      slug: bcSubdomain ? `${bcSubdomain}.bigcartel.com` : host,
      name: htmlSiteName,
      kind: 'bigcartel',
      count: bc.length
    }
  }

  // 5. Universal web store extractor (JSON-LD, Microdata, Next.js state, DOM product grid + homepage auto-discovery).
  try {
    const universal = await fetchUniversalCatalog(normalized, {
      allowDiscovery: true,
      maxPages: 1
    })

    if (universal.items.length > 0) {
      return {
        slug: universal.storeId,
        name: universal.siteName,
        kind: 'universal',
        count: universal.items.length
      }
    }
  } catch {
    if (!pageRes) {
      return { status: 502, error: `Couldn't reach ${host}` }
    }
  }

  return {
    status: 422,
    error: `Couldn't find products at ${normalized}. Try pasting the store's shop or new-arrivals page URL.`
  }
}

/** Resolve a canonical display name for any store ID, or null if unavailable. */
export const fetchStoreName = async (rawId: string): Promise<string | null> => {
  const storeId = normalizeStoreId(rawId)

  if (!storeId) {
    return null
  }

  if (isShopifySlug(storeId)) {
    return fetchShopifyMetaName(storeId)
  }

  if (isOmightyStore(storeId)) {
    return omightyName(storeId)
  }

  const shopifyMeta = await fetchShopifyMetaName(storeId)

  if (shopifyMeta) {
    return shopifyMeta
  }

  try {
    const res = await safeFetch(storeEntryUrl(storeId), {
      headers: HTML_HEADERS,
      timeoutMs: 8_000,
      retries: 1
    })

    if (res.ok) {
      const html = await res.text()
      const name = extractSiteName(cheerio.load(html), storeId)

      return name || null
    }
  } catch {
    return null
  }

  return null
}

/**
 * Advisory reachability probe for `/api/health`.
 * Only marks a store dead on definitive removal (404/410) or unreachable
 * Shopify store, never deleting saved web brands over transient blips.
 */
export const checkStoreHealth = async (rawId: string): Promise<boolean> => {
  const storeId = normalizeStoreId(rawId)

  if (!storeId || !isValidStoreId(storeId)) {
    return false
  }

  if (isShopifySlug(storeId)) {
    try {
      const res = await safeFetch(
        `https://${storeId}.myshopify.com/products.json?limit=1`,
        { headers: JSON_HEADERS, timeoutMs: 7_000, retries: 1 }
      )

      // Keep on transient rate-limit; drop on 404/410/402/401.
      return res.ok || res.status === 429
    } catch {
      return false
    }
  }

  try {
    const res = await safeFetch(storeEntryUrl(storeId), {
      headers: isOmightyStore(storeId)
        ? { ...HTML_HEADERS, 'User-Agent': 'Mozilla/5.0' }
        : HTML_HEADERS,
      timeoutMs: 8_000,
      retries: 1
    })

    return res.status !== 404 && res.status !== 410
  } catch {
    // Transient timeout / DNS / Cloudflare hiccup shouldn't prune a saved store.
    return true
  }
}

export { storeHost }
