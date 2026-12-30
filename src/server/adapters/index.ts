import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import * as cheerio from 'cheerio'
import { unstable_cache } from 'next/cache'
import type { Product as IProduct } from '~/../types'
import type { StoreCatalog, StoreKind, StoreMeta } from '~/lib/catalog-types'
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
import { normalizeCatalog } from '~/server/normalize'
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

export const CATALOG_TTL_MS = 5 * 60_000
const compress = promisify(gzip)
const decompress = promisify(gunzip)

const BIGCARTEL_RE =
  /(?:api|assets)\.bigcartel\.com\/(?:v1\/)?accounts\/([a-z0-9-]+)/i

/**
 * In-memory hint of confirmed structured platforms (never caches `'universal'`
 * so transient Shopify/Woo/Squarespace/BigCartel failures never poison a store
 * for 24h, and probed catalogs are returned immediately without double-fetching).
 */
type StructuredPlatformKind = Exclude<StoreKind, 'universal'>
const PLATFORM_HINT_TTL_MS = 24 * 60 * 60_000
const platformKindHint = new Map<
  string,
  { kind: StructuredPlatformKind; at: number }
>()

const getKnownPlatformKind = (storeId: string): StructuredPlatformKind | null => {
  const hit = platformKindHint.get(storeId)
  if (!hit) return null
  if (Date.now() - hit.at >= PLATFORM_HINT_TTL_MS) {
    platformKindHint.delete(storeId)
    return null
  }
  return hit.kind
}

const rememberPlatformKind = (
  storeId: string,
  kind: StructuredPlatformKind
) => {
  platformKindHint.delete(storeId)
  platformKindHint.set(storeId, { kind, at: Date.now() })
  if (platformKindHint.size > 256) {
    platformKindHint.delete(platformKindHint.keys().next().value!)
  }
}

/**
 * Fetch a non-Shopify web store catalog. Uses a confirmed structured-platform
 * hint when present to skip probing; on cold miss, probes structured APIs once
 * and returns the fetched items directly (zero double-fetch).
 */
const loadWebCatalog = async (
  storeId: string
): Promise<{ items: IProduct[]; kind: StoreKind; siteName?: string | null }> => {
  if (isOmightyStore(storeId)) {
    rememberPlatformKind(storeId, 'omighty')
    return {
      items: await fetchOmightyCatalog(storeId),
      kind: 'omighty',
      siteName: omightyName(storeId)
    }
  }

  const hinted = getKnownPlatformKind(storeId)

  if (hinted === 'woocommerce') {
    const wc = await tryFetchWooCommerce(storeId)
    if (wc?.length) return { items: wc, kind: 'woocommerce' }
    platformKindHint.delete(storeId)
  } else if (hinted === 'squarespace') {
    const sq = await tryFetchSquarespace(storeId)
    if (sq?.items.length) {
      return { items: sq.items, kind: 'squarespace', siteName: sq.siteName }
    }
    platformKindHint.delete(storeId)
  } else if (hinted === 'bigcartel') {
    const bc = await tryFetchBigCartel(storeId)
    if (bc?.length) return { items: bc, kind: 'bigcartel' }
    platformKindHint.delete(storeId)
  }

  // Probe structured storefront APIs in parallel and return winning result directly.
  const [wc, sq, bc] = await Promise.all([
    tryFetchWooCommerce(storeId),
    tryFetchSquarespace(storeId),
    tryFetchBigCartel(storeId)
  ])

  if (wc?.length) {
    rememberPlatformKind(storeId, 'woocommerce')
    return { items: wc, kind: 'woocommerce' }
  }
  if (sq?.items.length) {
    rememberPlatformKind(storeId, 'squarespace')
    return { items: sq.items, kind: 'squarespace', siteName: sq.siteName }
  }
  if (bc?.length) {
    rememberPlatformKind(storeId, 'bigcartel')
    return { items: bc, kind: 'bigcartel' }
  }

  const universal = await fetchUniversalCatalog(storeId, {
    allowDiscovery: !storeId.includes('/'),
    maxPages: 3
  })

  if (!universal.items.length) {
    throw new Error(`No products found at ${storeId}`)
  }

  // Do NOT persist `'universal'` in platformKindHint so transient structured-API
  // blips recover automatically on next refresh.
  return {
    items: universal.items,
    kind: 'universal',
    siteName: universal.siteName
  }
}

const cachedWebCatalog = unstable_cache(
  async (storeId: string) => {
    const result = await loadWebCatalog(storeId)

    return {
      at: Date.now(),
      kind: result.kind,
      siteName: result.siteName ?? null,
      body: (await compress(JSON.stringify(result.items))).toString('base64')
    }
  },
  ['web-catalog-v4'],
  { revalidate: 300 }
)

const cachedStoreDisplayName = unstable_cache(
  async (storeId: string, kind: StoreKind): Promise<string> => {
    if (kind === 'omighty' || isOmightyStore(storeId)) {
      return omightyName(storeId)
    }
    if (kind === 'shopify' || isShopifySlug(storeId)) {
      return (await fetchShopifyMetaName(storeId)) ?? storeDisplayLabel(storeId)
    }
    const fetched = await fetchStoreName(storeId)
    return fetched || storeDisplayLabel(storeId)
  },
  ['store-display-name-v1'],
  { revalidate: 86_400 }
)

const memCache = new Map<string, CatalogSnapshot & { cachedAt: number }>()
const inflight = new Map<string, Promise<IProduct[]>>()
const compactMemCache = new Map<
  string,
  { catalog: StoreCatalog; cachedAt: number }
>()
const compactInflight = new Map<string, Promise<StoreCatalog>>()
const SWR_FLOOR_MS = 15_000

/**
 * Fetch any store's raw adapter catalog (Shopify slug, O-Mighty, WooCommerce,
 * Squarespace, Big Cartel, or any generic web shop).
 */
export const fetchStoreCatalog = (rawId: string): Promise<IProduct[]> => {
  const storeId = normalizeStoreId(rawId)

  if (!storeId) {
    return Promise.resolve([])
  }

  const hit = memCache.get(storeId)
  const now = Date.now()

  if (hit && (now - hit.at < CATALOG_TTL_MS || now - hit.cachedAt < SWR_FLOOR_MS)) {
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

    if (!isOmightyStore(storeId) && !storeId.includes('/')) {
      const known = getKnownPlatformKind(storeId)
      if (known === 'shopify') {
        return fetchShopifyCatalog(storeId)
      }
      if (!known) {
        const probe = await checkShopifyProductsEndpoint(storeOrigin(storeId))
        if (probe.ok) {
          rememberPlatformKind(storeId, 'shopify')
          return fetchShopifyCatalog(storeId)
        }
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
 * Fetch a store's compact, canonically normalized StoreCatalog (with ETag,
 * store metadata, canonical sizes/categories/colors, and stripped payloads).
 */
export const fetchCompactStoreCatalog = (rawId: string): Promise<StoreCatalog> => {
  const storeId = normalizeStoreId(rawId)

  if (!storeId || !isValidStoreId(storeId)) {
    return Promise.reject(new Error(`Invalid store id: ${rawId}`))
  }

  const hit = compactMemCache.get(storeId)
  const now = Date.now()

  if (
    hit &&
    (now - hit.catalog.fetchedAt < CATALOG_TTL_MS || now - hit.cachedAt < SWR_FLOOR_MS)
  ) {
    return Promise.resolve(hit.catalog)
  }

  const going = compactInflight.get(storeId)

  if (going) {
    return going
  }

  const load = (async (): Promise<StoreCatalog> => {
    let rawItems: IProduct[] = []
    let fetchedAt = Date.now()
    let kind: StoreKind = 'universal'
    let siteName: string | null = null

    if (isShopifySlug(storeId)) {
      kind = 'shopify'
      const [snap, name] = await Promise.all([
        fetchShopifyCatalog(storeId),
        cachedStoreDisplayName(storeId, 'shopify')
      ])
      rawItems = snap.items
      fetchedAt = snap.at
      siteName = name
    } else if (isOmightyStore(storeId)) {
      kind = 'omighty'
      const { at, body } = await cachedWebCatalog(storeId)
      rawItems = JSON.parse(
        (await decompress(Buffer.from(body, 'base64'))).toString()
      ) as IProduct[]
      fetchedAt = at
      siteName = omightyName(storeId)
    } else {
      let isCustomShopify = false

      if (!storeId.includes('/')) {
        const known = getKnownPlatformKind(storeId)
        if (known === 'shopify') {
          isCustomShopify = true
        } else if (!known) {
          const probe = await checkShopifyProductsEndpoint(storeOrigin(storeId))
          if (probe.ok) {
            rememberPlatformKind(storeId, 'shopify')
            isCustomShopify = true
          }
        }
      }

      if (isCustomShopify) {
        kind = 'shopify'
        const [snap, name] = await Promise.all([
          fetchShopifyCatalog(storeId),
          cachedStoreDisplayName(storeId, 'shopify')
        ])
        rawItems = snap.items
        fetchedAt = snap.at
        siteName = name
      } else {
        const cached = await cachedWebCatalog(storeId)
        rawItems = JSON.parse(
          (await decompress(Buffer.from(cached.body, 'base64'))).toString()
        ) as IProduct[]
        fetchedAt = cached.at
        kind = cached.kind ?? rawItems[0]?.storeKind ?? 'universal'
        siteName =
          cached.siteName ??
          (await cachedStoreDisplayName(storeId, kind))
      }
    }

    const origin = rawItems[0]?.storeOrigin ?? storeOrigin(storeId)
    const store: StoreMeta = {
      id: storeId,
      name: siteName || storeDisplayLabel(storeId),
      kind,
      origin
    }

    return normalizeCatalog(rawItems, store, fetchedAt)
  })()

  const next = load
    .then(catalog => {
      compactMemCache.delete(storeId)
      compactMemCache.set(storeId, { catalog, cachedAt: Date.now() })

      if (compactMemCache.size > 32) {
        compactMemCache.delete(compactMemCache.keys().next().value!)
      }

      return catalog
    })
    .finally(() => compactInflight.delete(storeId))

  compactInflight.set(storeId, next)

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
    // Still let structured APIs try before failing.
  }

  const shopify = await detectShopify(origin, pageHtml)

  if (shopify) {
    return {
      slug: shopify.slug,
      name: shopify.name ?? storeDisplayLabel(shopify.slug),
      kind: 'shopify',
      count: 1
    }
  }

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
    return true
  }
}

export { storeHost }
