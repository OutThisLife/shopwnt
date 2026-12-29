import * as cheerio from 'cheerio'
import type { Product as IProduct } from '~/../types'

type CheerioSelection = ReturnType<cheerio.CheerioAPI>
import {
  isSameStoreSite,
  normalizeStoreId,
  storeDisplayLabel,
  storeEntryUrl,
  storeOrigin
} from '~/lib/store-id'
import {
  HTML_HEADERS,
  makeProduct,
  parsePrice,
  resolveAssetUrl,
  safeFetch
} from './types'

const MAX_HTML_PAGES = 3

const PRICE_RE =
  /(?:(?:US|CA|AU|SG|HK|NZ)?\$|€|£|¥|USD|EUR|GBP|CAD|AUD|SGD)\s*\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*(?:\.\d{1,2})?\s*(?:USD|EUR|GBP|CAD|AUD|SGD|€|£|¥)/i

const SKIP_HREF_RE =
  /^(?:#|mailto:|tel:|javascript:)|\/(?:cart|checkout|account|login|signin|sign-in|register|signup|search|wishlist|privacy|terms|contact|about|faq|shipping|returns|policy|blog|journal|press|careers|help)\b/i

const SKIP_IMAGE_RE =
  /(?:sprite|spacer|pixel|blank|placeholder|favicon|icon|logo|badge|arrow|chevron|spinner|loading|1x1|facebook|instagram|tiktok|twitter|pinterest|payment|visa|mastercard|paypal|amex|klarna|afterpay)\b/i

const CATALOG_LINK_PATTERNS: [RegExp, number][] = [
  [
    /\/(?:new[-_]?arrivals?|new[-_]?products?|new[-_]?in|whats[-_]?new|latest|drops?)(?:\/|$)/i,
    10
  ],
  [/\/collections\/(?:all|new[^/]*|shop-all)(?:\/|$)/i, 9],
  [/\/(?:shop[-_]?all|all[-_]?products?|products\/1)(?:\/|$)/i, 8],
  [/\/(?:shop|store|products|catalog|catalogue|collections|merch)(?:\/|$)/i, 6],
  [/\/(?:clothing|apparel|women|womens|ready-to-wear|rtw)(?:\/|$)/i, 4]
]

const hashId = (input: string): string => {
  let h = 2166136261

  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }

  return (h >>> 0).toString(36)
}

const firstNonEmpty = (...values: unknown[]): string => {
  for (const v of values) {
    const s = `${v ?? ''}`.trim()

    if (s) {
      return s
    }
  }

  return ''
}

const pickSrcFromSrcset = (srcset: string | undefined): string | null => {
  if (!srcset) {
    return null
  }

  // Match srcset candidates without splitting on internal URL commas (e.g.
  // Cloudinary `w_800,f_auto,q_auto` or Cloudflare `/cdn-cgi/image/w=800,q=85`).
  const entries: { url: string; weight: number }[] = []
  const re = /(?:^|,\s+)(\S+?)(?:\s+(\d+(?:\.\d+)?[wx]))?(?=\s*(?:,\s+|$))/g
  let m: RegExpExecArray | null

  while ((m = re.exec(srcset.trim()))) {
    const url = m[1]?.replace(/,+$/, '')
    const desc = m[2]

    if (!url || url.startsWith('data:')) {
      continue
    }

    const weight = desc?.endsWith('w')
      ? Number.parseInt(desc, 10)
      : desc?.endsWith('x')
        ? Number.parseFloat(desc) * 400
        : 400

    entries.push({ url, weight: Number.isFinite(weight) ? weight : 400 })
  }

  if (!entries.length) {
    return null
  }

  // Prefer a crisp medium-large photo (around 800-1400w) without downloading 6K originals.
  entries.sort((a, b) => Math.abs(a.weight - 1000) - Math.abs(b.weight - 1000))

  return entries[0].url
}

const extractImageUrl = (
  el: CheerioSelection,
  baseUrl: string
): string | null => {
  const candidates = [
    el.attr('data-src'),
    el.attr('data-original'),
    el.attr('data-lazy-src'),
    el.attr('data-zoom-image'),
    pickSrcFromSrcset(el.attr('data-srcset')),
    pickSrcFromSrcset(el.attr('srcset')),
    el.attr('src')
  ]

  for (const raw of candidates) {
    const resolved = resolveAssetUrl(raw, baseUrl)

    if (!resolved) {
      continue
    }

    if (SKIP_IMAGE_RE.test(resolved) || resolved.endsWith('.svg')) {
      continue
    }

    const w = Number(el.attr('width') ?? 0)
    const h = Number(el.attr('height') ?? 0)

    if ((w > 0 && w < 48) || (h > 0 && h < 48)) {
      continue
    }

    return resolved
  }

  return null
}

const extractAllImages = (
  $: cheerio.CheerioAPI,
  scope: CheerioSelection,
  baseUrl: string
): string[] => {
  const out: string[] = []

  scope.find('img').each((_, img) => {
    const src = extractImageUrl($(img), baseUrl)

    if (src && !out.includes(src)) {
      out.push(src)
    }
  })

  // Also check CSS background-image on cards that render photos via divs.
  if (!out.length) {
    scope.find('[style*="background-image"]').each((_, node) => {
      const style = $(node).attr('style') ?? ''
      const m = /url\(['"]?([^'")]+)['"]?\)/i.exec(style)
      const src = resolveAssetUrl(m?.[1], baseUrl)

      if (src && !SKIP_IMAGE_RE.test(src) && !out.includes(src)) {
        out.push(src)
      }
    })
  }

  return out.slice(0, 6)
}

/** Extract clean storefront name from HTML metadata. */
export const extractSiteName = (
  $: cheerio.CheerioAPI,
  storeId: string
): string => {
  const og = $('meta[property="og:site_name"]').attr('content')?.trim()

  if (og && og.length <= 48) {
    return og
  }

  const appName = $('meta[name="application-name"]').attr('content')?.trim()

  if (appName && appName.length <= 48) {
    return appName
  }

  const title = $('title').first().text().replace(/\s+/g, ' ').trim()

  if (title) {
    // Strip common taglines ("Brand | Shop Women's Clothing" -> "Brand").
    const pieces = title
      .split(/\s*[|–—•·]\s*|\s+-\s+/)
      .map(p => p.trim())
      .filter(Boolean)

    const best = pieces.find(
      p =>
        p.length >= 2 &&
        p.length <= 36 &&
        !/^(home|shop|shop all|products|all products|all items|new|new in|new arrivals|collections|catalog|catalogue|store|all)$/i.test(
          p
        )
    )

    if (best) {
      return best
    }
  }

  return storeDisplayLabel(storeId)
}

const collectJsonLdNodes = (data: unknown, out: Record<string, unknown>[]) => {
  if (!data || typeof data !== 'object') {
    return
  }

  if (Array.isArray(data)) {
    for (const item of data) {
      collectJsonLdNodes(item, out)
    }

    return
  }

  const obj = data as Record<string, unknown>

  if (Array.isArray(obj['@graph'])) {
    collectJsonLdNodes(obj['@graph'], out)
  }

  if (Array.isArray(obj.itemListElement)) {
    for (const entry of obj.itemListElement) {
      if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>

        collectJsonLdNodes(rec.item ?? rec, out)
      }
    }
  }

  if (obj.mainEntity) {
    collectJsonLdNodes(obj.mainEntity, out)
  }

  const rawType = obj['@type']
  const types = (Array.isArray(rawType) ? rawType : [rawType]).map(t =>
    `${t ?? ''}`.toLowerCase()
  )

  if (types.some(t => t === 'product' || t === 'productgroup')) {
    out.push(obj)
  }
}

const stringsFromJsonLdImage = (raw: unknown, baseUrl: string): string[] => {
  if (!raw) {
    return []
  }

  if (typeof raw === 'string') {
    const u = resolveAssetUrl(raw, baseUrl)

    return u ? [u] : []
  }

  if (Array.isArray(raw)) {
    return raw.flatMap(i => stringsFromJsonLdImage(i, baseUrl))
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>

    return stringsFromJsonLdImage(obj.url ?? obj.contentUrl, baseUrl)
  }

  return []
}

const extractFromJsonLd = (
  $: cheerio.CheerioAPI,
  storeId: string,
  baseUrl: string
): IProduct[] => {
  const nodes: Record<string, unknown>[] = []

  $('script[type="application/ld+json"]').each((_, el) => {
    const text = $(el).text().trim()

    if (!text) {
      return
    }

    try {
      collectJsonLdNodes(JSON.parse(text), nodes)
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  })

  const products: IProduct[] = []
  const seen = new Set<string>()

  for (const node of nodes) {
    const title = `${node.name ?? ''}`.trim()
    const rawUrl = `${node.url ?? ''}`.trim()
    const url = resolveAssetUrl(rawUrl, baseUrl)
    const images = stringsFromJsonLdImage(node.image, baseUrl)

    if (!title || !url || !images.length || seen.has(url)) {
      continue
    }

    const rawOffers = node.offers
    const offerList = (
      Array.isArray(rawOffers) ? rawOffers : rawOffers ? [rawOffers] : []
    ).filter((o): o is Record<string, unknown> => !!o && typeof o === 'object')

    const firstOffer = offerList[0]
    const priceRaw =
      firstOffer?.price ??
      firstOffer?.lowPrice ??
      (firstOffer?.priceSpecification as Record<string, unknown> | undefined)
        ?.price ??
      '0'

    const availability = `${firstOffer?.availability ?? ''}`.toLowerCase()
    const available = availability
      ? !availability.includes('outofstock') &&
        !availability.includes('soldout')
      : true

    const id = firstNonEmpty(node.sku, node.productID, node.mpn, hashId(url))
    const handle = new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? id

    seen.add(url)
    products.push(
      makeProduct({
        id,
        vendor: storeId,
        handle,
        title,
        url,
        price: parsePrice(priceRaw as string | number),
        currency: 'USD',
        storeKind: 'universal',
        storeOrigin: storeOrigin(storeId),
        images,
        productType: `${node.category ?? ''}`,
        bodyHtml: `${node.description ?? ''}`,
        available,
        createdAt: (node.releaseDate ?? node.datePublished ?? null) as
          string | null,
        updatedAt: (node.dateModified ?? null) as string | null
      })
    )
  }

  return products
}

const extractFromMicrodata = (
  $: cheerio.CheerioAPI,
  storeId: string,
  baseUrl: string
): IProduct[] => {
  const products: IProduct[] = []
  const seen = new Set<string>()

  $('[itemtype*="schema.org/Product" i]').each((_, el) => {
    const card = $(el)
    const title = (
      card.find('[itemprop="name"]').first().attr('content') ??
      card.find('[itemprop="name"]').first().text()
    )
      .replace(/\s+/g, ' ')
      .trim()

    const rawHref =
      card.find('[itemprop="url"]').first().attr('href') ??
      card.find('[itemprop="url"]').first().attr('content') ??
      card.find('a[href]').first().attr('href')

    const url = resolveAssetUrl(rawHref, baseUrl)

    if (!title || !url || seen.has(url)) {
      return
    }

    const images = [
      resolveAssetUrl(
        card.find('[itemprop="image"]').first().attr('content') ??
          card.find('[itemprop="image"]').first().attr('src'),
        baseUrl
      ),
      ...extractAllImages($, card, baseUrl)
    ].filter((s): s is string => !!s)

    if (!images.length) {
      return
    }

    const priceRaw =
      card.find('[itemprop="price"]').first().attr('content') ??
      card.find('[itemprop="price"]').first().text() ??
      PRICE_RE.exec(card.text())?.[0] ??
      '0'

    const avail = (
      card.find('[itemprop="availability"]').first().attr('href') ??
      card.find('[itemprop="availability"]').first().attr('content') ??
      ''
    ).toLowerCase()

    const available = avail
      ? !avail.includes('outofstock') && !avail.includes('soldout')
      : !/\bsold\s*out\b/i.test(card.text())

    const id = hashId(url)

    seen.add(url)
    products.push(
      makeProduct({
        id,
        vendor: storeId,
        handle: new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? id,
        title,
        url,
        price: parsePrice(priceRaw),
        currency: 'USD',
        storeKind: 'universal',
        storeOrigin: storeOrigin(storeId),
        images,
        available
      })
    )
  })

  return products
}

const isProductLikeRecord = (obj: unknown): obj is Record<string, unknown> => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return false
  }

  const r = obj as Record<string, unknown>
  const hasTitle =
    typeof (r.title ?? r.name) === 'string' &&
    `${r.title ?? r.name}`.trim().length > 1
  const hasPrice =
    r.price !== undefined ||
    r.salePrice !== undefined ||
    r.minPrice !== undefined ||
    (r.priceRange !== undefined && typeof r.priceRange === 'object')
  const hasImage =
    typeof r.image === 'string' ||
    typeof r.imageUrl === 'string' ||
    typeof r.featuredImage === 'string' ||
    (r.featuredImage !== null && typeof r.featuredImage === 'object') ||
    (Array.isArray(r.images) && r.images.length > 0)
  const hasPath =
    typeof (r.url ?? r.href ?? r.permalink ?? r.slug ?? r.handle) === 'string'

  return hasTitle && hasPrice && hasImage && hasPath
}

const extractFromNextData = (
  $: cheerio.CheerioAPI,
  storeId: string,
  baseUrl: string
): IProduct[] => {
  const raw = $('#__NEXT_DATA__').text().trim()

  if (!raw) {
    return []
  }

  let root: unknown

  try {
    root = JSON.parse(raw)
  } catch {
    return []
  }

  let bestArray: Record<string, unknown>[] = []
  let visited = 0
  const MAX_VISITS = 4000

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || visited > MAX_VISITS) {
      return
    }

    visited++

    if (Array.isArray(node)) {
      if (node.length >= 3 && node.length > bestArray.length) {
        const hits = node.filter(isProductLikeRecord)

        if (hits.length >= Math.max(3, Math.floor(node.length * 0.6))) {
          bestArray = hits

          return
        }
      }

      for (const item of node.slice(0, 60)) {
        walk(item)
      }

      return
    }

    for (const val of Object.values(node as Record<string, unknown>)) {
      walk(val)
    }
  }

  walk(root)

  if (!bestArray.length) {
    return []
  }

  const origin = storeOrigin(storeId)
  const products: IProduct[] = []
  const seen = new Set<string>()

  for (const r of bestArray) {
    const title = `${r.title ?? r.name ?? ''}`.trim()
    const rawPath = `${r.url ?? r.href ?? r.permalink ?? ''}`.trim()
    const slug = `${r.slug ?? r.handle ?? ''}`.trim()
    const url =
      resolveAssetUrl(rawPath, baseUrl) ??
      (slug ? `${origin}/products/${slug.replace(/^\/+/, '')}` : null)

    if (!title || !url || seen.has(url)) {
      continue
    }

    const imgs: string[] = []
    const addImg = (v: unknown) => {
      if (typeof v === 'string') {
        const u = resolveAssetUrl(v, baseUrl)

        if (u && !imgs.includes(u)) {
          imgs.push(u)
        }
      } else if (v && typeof v === 'object') {
        const o = v as Record<string, unknown>

        addImg(o.url ?? o.src ?? o.originalSrc)
      }
    }

    addImg(r.image)
    addImg(r.imageUrl)
    addImg(r.featuredImage)

    if (Array.isArray(r.images)) {
      r.images.slice(0, 6).forEach(addImg)
    }

    if (!imgs.length) {
      continue
    }

    const priceRange =
      r.priceRange && typeof r.priceRange === 'object'
        ? (r.priceRange as Record<string, unknown>)
        : null
    let rawPrice: unknown =
      r.salePrice ??
      r.price ??
      r.minPrice ??
      (priceRange?.minVariantPrice as Record<string, unknown> | undefined)
        ?.amount ??
      priceRange?.min ??
      priceRange?.low

    if (rawPrice && typeof rawPrice === 'object') {
      const po = rawPrice as Record<string, unknown>

      rawPrice = po.amount ?? po.value ?? po.min ?? po.regular
    }

    const id = firstNonEmpty(r.id, r._id, slug, hashId(url))

    seen.add(url)
    products.push(
      makeProduct({
        id,
        vendor: storeId,
        handle: slug || id,
        title,
        url,
        price: parsePrice(rawPrice as string | number),
        currency: 'USD',
        storeKind: 'universal',
        storeOrigin: origin,
        images: imgs,
        productType: `${r.productType ?? r.category ?? ''}`,
        available:
          r.available !== false && r.inStock !== false && r.soldOut !== true,
        createdAt: (r.publishedAt ?? r.createdAt ?? null) as string | null,
        updatedAt: (r.updatedAt ?? null) as string | null
      })
    )
  }

  return products
}

/**
 * Universal DOM product-card grid extractor.
 * Finds repeating sibling cards that each contain a same-site link, a real
 * product photo, a price, and a title — works on virtually any server-rendered
 * storefront even with zero JSON-LD or standard API.
 */
const extractFromDomGrid = (
  $: cheerio.CheerioAPI,
  storeId: string,
  baseUrl: string
): IProduct[] => {
  const origin = storeOrigin(storeId)
  const clone = cheerio.load($.html())

  clone('script, style, noscript, template, svg').remove()

  interface CandidateCard {
    url: string
    title: string
    price: string
    images: string[]
    available: boolean
  }

  const extractCard = (el: CheerioSelection): CandidateCard | null => {
    const text = el.text().replace(/\s+/g, ' ').trim()

    if (!text || text.length > 600) {
      return null
    }

    const priceMatch = PRICE_RE.exec(text)

    if (!priceMatch) {
      return null
    }

    const images = extractAllImages(clone, el, baseUrl)

    if (!images.length) {
      return null
    }

    // Pick the primary product link on the card.
    const links = el.is('a[href]')
      ? [el]
      : el
          .find('a[href]')
          .toArray()
          .map(a => clone(a))

    let productUrl: string | null = null
    let linkTitle = ''

    for (const a of links) {
      const href = a.attr('href')?.trim() ?? ''

      if (!href || SKIP_HREF_RE.test(href)) {
        continue
      }

      const resolved = resolveAssetUrl(href, baseUrl)

      if (!resolved || !isSameStoreSite(resolved, origin)) {
        continue
      }

      // Skip links back to the exact listing page itself.
      if (resolved.replace(/\/+$/, '') === baseUrl.replace(/\/+$/, '')) {
        continue
      }

      productUrl = resolved
      linkTitle = (a.attr('title') ?? a.attr('aria-label') ?? '').trim()
      break
    }

    if (!productUrl) {
      return null
    }

    const titleCandidate =
      el
        .find(
          'h1, h2, h3, h4, [class*="title" i], [class*="name" i], [class*="product-title" i]'
        )
        .first()
        .text()
        .replace(/\s+/g, ' ')
        .trim() ||
      linkTitle ||
      el.find('img[alt]').first().attr('alt')?.trim() ||
      text
        .replace(PRICE_RE, '')
        .replace(/\b(sold\s*out|new|sale|quick\s*(?:view|add|shop))\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()

    const cleanTitle = titleCandidate
      .replace(PRICE_RE, '')
      .replace(/\s+/g, ' ')
      .trim()

    if (!cleanTitle || cleanTitle.length < 2 || cleanTitle.length > 160) {
      return null
    }

    const available = !/\b(sold\s*out|out\s*of\s*stock)\b/i.test(text)

    return {
      url: productUrl,
      title: cleanTitle,
      price: parsePrice(priceMatch[0]),
      images,
      available
    }
  }

  let bestCards: CandidateCard[] = []
  let bestScore = 0

  // Inspect candidate grid parents whose children look like repeated product cards.
  clone('ul, ol, section, main, div, tbody').each((_, container) => {
    const parent = clone(container)

    if (parent.closest('header, nav, footer').length > 0) {
      return
    }

    const children = parent.children().toArray()

    if (children.length < 2 || children.length > 600) {
      return
    }

    const cards: CandidateCard[] = []
    const seenUrls = new Set<string>()

    for (const child of children) {
      const card = extractCard(clone(child))

      if (card && !seenUrls.has(card.url)) {
        seenUrls.add(card.url)
        cards.push(card)
      }
    }

    if (cards.length < 2) {
      return
    }

    // Score prefers clean, dense grids (high ratio of valid cards to total children).
    const density = cards.length / children.length
    const score = cards.length * (0.5 + density)

    if (score > bestScore) {
      bestScore = score
      bestCards = cards
    }
  })

  return bestCards.map(c => {
    const id = hashId(c.url)

    return makeProduct({
      id,
      vendor: storeId,
      handle: new URL(c.url).pathname.split('/').filter(Boolean).at(-1) ?? id,
      title: c.title,
      url: c.url,
      price: c.price,
      currency: 'USD',
      storeKind: 'universal',
      storeOrigin: origin,
      images: c.images,
      available: c.available
    })
  })
}

const findNextPageUrl = (
  $: cheerio.CheerioAPI,
  currentUrl: string,
  origin: string
): string | null => {
  const relNext =
    $('link[rel="next"]').attr('href') ?? $('a[rel="next"]').attr('href')

  if (relNext) {
    const u = resolveAssetUrl(relNext, currentUrl)

    if (u && isSameStoreSite(u, origin) && u !== currentUrl) {
      return u
    }
  }

  const current = new URL(currentUrl)
  const currentPage = Number(
    current.searchParams.get('page') ??
      /\/page\/(\d+)/.exec(current.pathname)?.[1] ??
      '1'
  )
  const targetPage = currentPage + 1

  let candidate: string | null = null

  $('a[href]').each((_, a) => {
    if (candidate) {
      return
    }

    const href = $(a).attr('href')?.trim() ?? ''
    const resolved = resolveAssetUrl(href, currentUrl)

    if (
      !resolved ||
      !isSameStoreSite(resolved, origin) ||
      resolved === currentUrl
    ) {
      return
    }

    const u = new URL(resolved)
    const pParam = Number(u.searchParams.get('page') ?? u.searchParams.get('p'))
    const pPath = Number(/\/page\/(\d+)/.exec(u.pathname)?.[1])

    if (pParam === targetPage || pPath === targetPage) {
      candidate = resolved
    }
  })

  return candidate
}

const parsePageProducts = (
  html: string,
  storeId: string,
  pageUrl: string
): { $: cheerio.CheerioAPI; items: IProduct[] } => {
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '')
  const $ = cheerio.load(cleaned)

  const candidates = [
    extractFromJsonLd($, storeId, pageUrl),
    extractFromMicrodata($, storeId, pageUrl),
    extractFromNextData($, storeId, pageUrl),
    extractFromDomGrid($, storeId, pageUrl)
  ]

  // Pick the strategy that extracted the richest catalog from this page.
  candidates.sort((a, b) => b.length - a.length)

  return { $, items: candidates[0] ?? [] }
}

/** Find promising catalog links on a splash homepage (e.g. `/new`, `/shop`, `/products`). */
export const discoverCatalogUrls = (
  $: cheerio.CheerioAPI,
  pageUrl: string,
  origin: string
): string[] => {
  const scored = new Map<string, number>()

  $('a[href]').each((_, a) => {
    const el = $(a)
    const href = el.attr('href')?.trim() ?? ''

    if (!href || SKIP_HREF_RE.test(href)) {
      return
    }

    const resolved = resolveAssetUrl(href, pageUrl)

    if (!resolved || !isSameStoreSite(resolved, origin)) {
      return
    }

    const u = new URL(resolved)
    const cleanUrl = `${u.origin}${u.pathname.replace(/\/+$/, '')}`

    if (cleanUrl === pageUrl.replace(/\/+$/, '') || u.pathname === '/') {
      return
    }

    let score = 0

    for (const [re, weight] of CATALOG_LINK_PATTERNS) {
      if (re.test(u.pathname)) {
        score = Math.max(score, weight)
      }
    }

    const label = el.text().replace(/\s+/g, ' ').trim()

    if (
      /^(new|new arrivals|new in|shop|shop all|all products|everything|catalog)$/i.test(
        label
      )
    ) {
      score += 5
    }

    if (score > 0) {
      scored.set(cleanUrl, Math.max(scored.get(cleanUrl) ?? 0, score))
    }
  })

  return [...scored.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([u]) => u)
}

export interface UniversalCatalogResult {
  storeId: string
  siteName: string
  items: IProduct[]
}

/**
 * Fetch and parse products from any web store URL, following up to 3 pages of
 * pagination and auto-discovering catalog links when a bare homepage is pasted.
 */
export const fetchUniversalCatalog = async (
  storeId: string,
  options: { allowDiscovery?: boolean; maxPages?: number } = {}
): Promise<UniversalCatalogResult> => {
  const { allowDiscovery = false, maxPages = MAX_HTML_PAGES } = options
  const entryUrl = storeEntryUrl(storeId)
  const origin = storeOrigin(storeId)

  const res = await safeFetch(entryUrl, {
    headers: HTML_HEADERS,
    timeoutMs: 12_000,
    retries: 1
  })

  if (!res.ok) {
    throw new Error(`Could not read ${storeId} (HTTP ${res.status})`)
  }

  const finalUrl = res.url || entryUrl
  const html = await res.text()
  const parsed = parsePageProducts(html, storeId, finalUrl)
  const siteName = extractSiteName(parsed.$, storeId)

  let items = parsed.items
  let activeStoreId = storeId
  let active$ = parsed.$
  let activeUrl = finalUrl

  // If a bare homepage has no product grid, follow top shop/new-arrivals links.
  if (items.length < 2 && allowDiscovery) {
    const candidates = discoverCatalogUrls(parsed.$, finalUrl, origin)

    for (const candidateUrl of candidates) {
      try {
        const subRes = await safeFetch(candidateUrl, {
          headers: HTML_HEADERS,
          timeoutMs: 10_000,
          retries: 0
        })

        if (!subRes.ok) {
          continue
        }

        const resolvedUrl = subRes.url || candidateUrl
        const subId = normalizeStoreId(resolvedUrl)

        if (!subId) {
          continue
        }

        const subParsed = parsePageProducts(
          await subRes.text(),
          subId,
          resolvedUrl
        )

        if (subParsed.items.length >= 2) {
          items = subParsed.items
          activeStoreId = subId
          active$ = subParsed.$
          activeUrl = resolvedUrl
          break
        }
      } catch {
        // Try next candidate.
      }
    }
  }

  // Walk up to `maxPages` if pagination is present.
  if (items.length >= 4 && maxPages > 1) {
    const seen = new Set(items.map(i => i.url))
    let cursorUrl = activeUrl
    let cursor$ = active$

    for (let page = 2; page <= maxPages; page++) {
      const nextUrl = findNextPageUrl(cursor$, cursorUrl, origin)

      if (!nextUrl) {
        break
      }

      try {
        const nextRes = await safeFetch(nextUrl, {
          headers: HTML_HEADERS,
          timeoutMs: 10_000,
          retries: 0
        })

        if (!nextRes.ok) {
          break
        }

        const nextParsed = parsePageProducts(
          await nextRes.text(),
          activeStoreId,
          nextRes.url || nextUrl
        )

        let added = 0

        for (const item of nextParsed.items) {
          if (!seen.has(item.url)) {
            seen.add(item.url)
            items.push(item)
            added++
          }
        }

        if (!added) {
          break
        }

        cursorUrl = nextRes.url || nextUrl
        cursor$ = nextParsed.$
      } catch {
        break
      }
    }
  }

  return { storeId: activeStoreId, siteName, items }
}

/** Parse any generic product page (JSON-LD or size <select>) for the Variant Inspector. */
export const inspectUniversalProduct = async (rawUrl: string) => {
  const res = await safeFetch(rawUrl, {
    headers: HTML_HEADERS,
    timeoutMs: 10_000,
    retries: 1
  })

  if (!res.ok) {
    return null
  }

  const finalUrl = res.url || rawUrl
  const html = (await res.text()).replace(/<!--[\s\S]*?-->/g, '')
  const $ = cheerio.load(html)
  const origin = new URL(finalUrl).origin
  const handle =
    new URL(finalUrl).pathname.split('/').filter(Boolean).at(-1) ?? 'product'

  const nodes: Record<string, unknown>[] = []

  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      collectJsonLdNodes(JSON.parse($(el).text().trim()), nodes)
    } catch {
      // Ignore malformed JSON-LD.
    }
  })

  const productNode = nodes[0]
  const title =
    `${productNode?.name ?? ''}`.trim() ||
    $('meta[property="og:title"]').attr('content')?.trim() ||
    $('h1').first().text().replace(/\s+/g, ' ').trim()

  if (!title) {
    return null
  }

  const rawOffers = productNode?.offers
  const offers = (
    Array.isArray(rawOffers) ? rawOffers : rawOffers ? [rawOffers] : []
  ).filter((o): o is Record<string, unknown> => !!o && typeof o === 'object')

  if (offers.length) {
    return {
      origin,
      handle,
      title,
      productUrl: finalUrl,
      variants: offers.map((offer, idx) => {
        const priceNum = Number.parseFloat(
          parsePrice((offer.price ?? offer.lowPrice ?? '0') as string | number)
        )
        const avail = `${offer.availability ?? ''}`.toLowerCase()
        const available = avail
          ? !avail.includes('outofstock') && !avail.includes('soldout')
          : true

        return {
          id: idx + 1,
          title: `${offer.name ?? offer.sku ?? (offers.length === 1 ? 'Default' : `Option ${idx + 1}`)}`,
          price: Math.round(priceNum * 100),
          available,
          availableCount: null,
          inventoryQuantity: null,
          usWarehouse: null,
          hidden: false,
          cartUrl: resolveAssetUrl(`${offer.url ?? ''}`, finalUrl) ?? finalUrl
        }
      })
    }
  }

  // Fall back to size <select> options + page price, stripping scripts/nav/banners first.
  const priceMeta = $('meta[property="product:price:amount"]').attr('content')

  $('script, style, noscript, header, nav, footer').remove()

  const mainText = (
    $('main, [role="main"]').first().text() || $('body').text()
  ).replace(/\s+/g, ' ')
  const priceText = priceMeta ?? PRICE_RE.exec(mainText)?.[0] ?? '0'
  const priceCents = Math.round(Number.parseFloat(parsePrice(priceText)) * 100)
  const options: string[] = []

  $('select[name*="size" i] option, select[id*="size" i] option').each(
    (_, opt) => {
      const label = $(opt).text().trim()

      if (label && !/^(select|choose)/i.test(label)) {
        options.push(label)
      }
    }
  )

  if (!options.length && priceCents <= 0) {
    return null
  }

  return {
    origin,
    handle,
    title,
    productUrl: finalUrl,
    variants: (options.length ? options : ['Default']).map((label, idx) => ({
      id: idx + 1,
      title: label,
      price: priceCents,
      available: !/\bsold\s*out\b/i.test(label),
      availableCount: null,
      inventoryQuantity: null,
      usWarehouse: null,
      hidden: false,
      cartUrl: finalUrl
    }))
  }
}
