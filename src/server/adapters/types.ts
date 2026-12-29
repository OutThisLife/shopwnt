import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import type { Image, Option, Product as IProduct, Variant } from '~/../types'
import { isPublicHost, parseStoreUrl } from '~/lib/store-id'

export const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export const HTML_HEADERS: Record<string, string> = {
  'User-Agent': BROWSER_UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9'
}

export const JSON_HEADERS: Record<string, string> = {
  'User-Agent': BROWSER_UA,
  Accept: 'application/json'
}

import type { StoreKind } from '~/lib/catalog-types'
export type { StoreKind }

export interface VerifiedStore {
  slug: string
  name: string
  kind: StoreKind
  count: number
}

export interface CatalogSnapshot {
  at: number
  items: IProduct[]
}

const TRANSIENT_STATUS = new Set([429, 502, 503, 504, 520, 521, 522, 524])
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308])
const MAX_REDIRECTS = 5

class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SsrfBlockedError'
  }
}

const isPrivateIpv4 = (ip: string): boolean => {
  const parts = ip.split('.').map(Number)

  if (
    parts.length !== 4 ||
    parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)
  ) {
    return true
  }

  const [a, b] = parts

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  )
}

const isPrivateIp = (rawIp: string): boolean => {
  const ip = rawIp.toLowerCase()
  const kind = isIP(ip)

  if (kind === 4) {
    return isPrivateIpv4(ip)
  }

  if (kind === 6) {
    if (ip === '::' || ip === '::1') {
      return true
    }

    if (ip.startsWith('::ffff:')) {
      return isPrivateIpv4(ip.slice('::ffff:'.length))
    }

    const first = Number.parseInt(ip.split(':')[0] || '0', 16)

    // fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast).
    return (
      (first & 0xfe00) === 0xfc00 ||
      (first & 0xffc0) === 0xfe80 ||
      (first & 0xff00) === 0xff00
    )
  }

  return true
}

/** Resolve DNS live and block any hostname that points to a private/loopback/link-local IP. */
const assertPublicDestination = async (rawUrl: string): Promise<URL> => {
  const parsed = parseStoreUrl(rawUrl)

  if (!parsed || !isPublicHost(parsed.hostname)) {
    throw new SsrfBlockedError(`Blocked or invalid URL: ${rawUrl}`)
  }

  const host = parsed.hostname.toLowerCase()
  const records = await lookup(host, { all: true })

  if (!records.length || records.some(r => isPrivateIp(r.address))) {
    throw new SsrfBlockedError(
      `Blocked non-public address for ${parsed.hostname}`
    )
  }

  return parsed
}

/**
 * Fetch a public store URL with DNS + per-hop redirect SSRF checks,
 * timeout, and retry on transient origin/Cloudflare hiccups (e.g. 520).
 */
export const safeFetch = async (
  rawUrl: string,
  init: {
    headers?: Record<string, string>
    timeoutMs?: number
    retries?: number
    method?: string
  } = {}
): Promise<Response> => {
  const {
    headers = HTML_HEADERS,
    timeoutMs = 10_000,
    retries = 1,
    method = 'GET'
  } = init

  const initialUrl = await assertPublicDestination(rawUrl)

  let lastRes: Response | null = null
  let lastErr: unknown = null

  for (let attempt = 0; attempt <= retries; attempt++) {
    // Legacy PHP/CodeIgniter origins (like O-Mighty) can 520 when a long
    // browser UA overflows their serialized session cookie header; retry with
    // a compact UA when that happens.
    const reqHeaders: Record<string, string> =
      attempt > 0 && lastRes?.status === 520
        ? { ...headers, 'User-Agent': 'Mozilla/5.0' }
        : headers

    try {
      let currentUrl = initialUrl
      let res: Response | null = null

      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        res = await fetch(currentUrl.toString(), {
          method,
          headers: reqHeaders,
          cache: 'no-store',
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs)
        })

        if (REDIRECT_STATUS.has(res.status)) {
          const location = res.headers.get('location')

          if (!location || hop === MAX_REDIRECTS) {
            break
          }

          const nextUrl = new URL(location, currentUrl).toString()

          currentUrl = await assertPublicDestination(nextUrl)
          continue
        }

        break
      }

      if (!res) {
        throw new Error(`No response from ${rawUrl}`)
      }

      // Attach final validated URL onto the response when manual redirect resolved one.
      if (!res.url) {
        Object.defineProperty(res, 'url', {
          value: currentUrl.toString(),
          configurable: true
        })
      }

      if (!TRANSIENT_STATUS.has(res.status) || attempt === retries) {
        return res
      }

      lastRes = res
    } catch (err) {
      if (err instanceof SsrfBlockedError) {
        throw err
      }

      lastErr = err

      if (attempt === retries) {
        throw err
      }
    }

    await new Promise(r => setTimeout(r, 250 * (attempt + 1)))
  }

  if (lastRes) {
    return lastRes
  }

  throw lastErr ?? new Error(`Failed to fetch ${rawUrl}`)
}

export const resolveAssetUrl = (
  raw: string | undefined | null,
  baseUrl: string
): string | null => {
  const s = (raw ?? '').trim()

  if (!s || s.startsWith('data:') || s.startsWith('javascript:')) {
    return null
  }

  try {
    const resolved = new URL(s, baseUrl)

    if (
      (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') ||
      !isPublicHost(resolved.hostname)
    ) {
      return null
    }

    return resolved.toString()
  } catch {
    return null
  }
}

/** Parse a price string like "$48.00", "48.00 USD", "€1.290,00", "£39" into "48.00". */
export const parsePrice = (raw: string | number | null | undefined): string => {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw.toFixed(2) : '0.00'
  }

  const text = `${raw ?? ''}`.trim()

  if (!text) {
    return '0.00'
  }

  // Match first currency-like number (handling thousands separators & European decimals).
  const match = text.match(/(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:([.,])(\d{1,2}))?/)

  if (!match) {
    return '0.00'
  }

  let whole = match[1].replace(/[.,\s]/g, '')
  const frac = match[3] ?? '00'

  // Handle plain decimal like "48.00" or "48,50" where match[1] wasn't thousands-grouped.
  if (!match[3] && /[.,]\d{1,2}$/.test(match[1])) {
    const parts = match[1].split(/[.,]/)
    const dec = parts.pop() ?? '00'

    whole = parts.join('').replace(/\s/g, '')

    const n = Number.parseFloat(`${whole}.${dec}`)

    return Number.isFinite(n) ? n.toFixed(2) : '0.00'
  }

  const n = Number.parseFloat(`${whole}.${frac}`)

  return Number.isFinite(n) ? n.toFixed(2) : '0.00'
}

const CATEGORY_RULES: [RegExp, string][] = [
  [/\b(bikini|swim|swimsuit|monokini|sarong|rashguard)\b/i, 'Swim'],
  [
    /\b(dress|gown|sundress|slip\s+dress|mini\s+dress|maxi\s+dress|midi|romper|jumpsuit|playsuit)\b/i,
    'Dresses'
  ],
  [/\b(set|two[- ]piece|co[- ]?ord|matching)\b/i, 'Sets'],
  [
    /\b(skirt|mini\s+skirt|skort|shorts?|pants?|trousers?|capri|gaucho|culottes?|jeans?|denim|leggings?|joggers?|sweatpants?|bloomers?|flares?|cargo)\b/i,
    'Bottoms'
  ],
  [
    /\b(cami|camisole|tank|tee|t-?shirt|top|blouse|shirt|corset|bustier|bralette|bra|bodysuit|hoodie|sweatshirt|sweater|knit|cardigan|pullover|bolero|shrug|vest|jacket|coat|blazer|crop|baby\s*tee|halter)\b/i,
    'Tops'
  ],
  [
    /\b(heels?|boots?|shoes?|sandals?|sneakers?|loafers?|flats?|mules?|clogs?|slides?|platforms?)\b/i,
    'Shoes'
  ],
  [
    /\b(bag|tote|purse|clutch|backpack|pouch|wallet|belt|hat|cap|beanie|scarf|gloves?|socks?|tights?|sunglasses|eyewear|necklace|choker|earrings?|ring|bracelet|jewelry|jewellery|charm|hair\s*clip|bow|ribbon|keychain|plush|sticker)\b/i,
    'Accessories'
  ],
  [
    /\b(lingerie|thong|brief|panty|panties|garter|teddy|chemise|robe|pajama|pyjama|sleep)\b/i,
    'Intimates'
  ]
]

export const inferCategory = (
  title: string,
  explicit?: string | null
): string => {
  const cleanExplicit = `${explicit ?? ''}`.trim()

  if (cleanExplicit) {
    return cleanExplicit
  }

  for (const [re, label] of CATEGORY_RULES) {
    if (re.test(title)) {
      return label
    }
  }

  return ''
}

export interface ProductSeed {
  id: string
  vendor: string
  handle: string
  title: string
  url: string
  price: string
  currency?: string
  storeKind?: StoreKind
  storeOrigin?: string
  images: string[]
  productType?: string
  tags?: string[]
  bodyHtml?: string
  available?: boolean
  createdAt?: Date | string | null
  updatedAt?: Date | string | null
  options?: { name: string; values: string[] }[]
  variants?: {
    id: string
    title: string
    price: string
    available: boolean
    option1?: string
    option2?: string
    option3?: string
    cartUrl?: string | null
    compareAtPrice?: string
  }[]
}

const EPOCH_ZERO = new Date(0)

const toDate = (v: Date | string | null | undefined): Date => {
  if (!v) {
    return EPOCH_ZERO
  }

  const d = v instanceof Date ? v : new Date(v)

  return Number.isFinite(d.getTime()) ? d : EPOCH_ZERO
}

/** Build a normalized shopwnt Product object from any adapter's parsed data. */
export const makeProduct = (seed: ProductSeed): IProduct => {
  const created = toDate(seed.createdAt)
  const updated = toDate(seed.updatedAt ?? seed.createdAt)
  const price = parsePrice(seed.price)

  const images: Image[] = [...new Set(seed.images.filter(Boolean))].map(
    (src, idx) => ({
      id: `${seed.id}-img-${idx}`,
      created_at: created,
      updated_at: updated,
      position: idx + 1,
      product_id: seed.id,
      variant_ids: [],
      src,
      width: 0,
      height: 0
    })
  )

  const options: Option[] = (seed.options ?? [])
    .filter(o => o.name && o.values.length > 0)
    .map((o, idx) => ({
      name: o.name,
      position: idx + 1,
      values: [...new Set(o.values.map(v => v.trim()).filter(Boolean))]
    }))

  const variants: Variant[] =
    seed.variants && seed.variants.length > 0
      ? seed.variants.map((v, idx) => ({
          id: v.id,
          available: v.available,
          cartUrl: v.cartUrl ?? undefined,
          compare_at_price: v.compareAtPrice ?? '',
          created_at: created,
          updated_at: updated,
          grams: 0,
          inventory_management: '',
          inventory_quantity: v.available ? 1 : 0,
          old_inventory_quantity: 0,
          option1: v.option1 ?? v.title ?? 'Default',
          option2: v.option2,
          option3: v.option3,
          position: idx + 1,
          price: parsePrice(v.price || price),
          product_id: seed.id,
          requires_shipping: true,
          sku: '',
          taxable: true,
          title: v.title || 'Default',
          weight_unit: 'g',
          weight: 0
        }))
      : [
          {
            id: `${seed.id}-default`,
            available: seed.available ?? true,
            cartUrl: seed.url,
            compare_at_price: '',
            created_at: created,
            updated_at: updated,
            grams: 0,
            inventory_management: '',
            inventory_quantity: (seed.available ?? true) ? 1 : 0,
            old_inventory_quantity: 0,
            option1: 'Default',
            position: 1,
            price,
            product_id: seed.id,
            requires_shipping: true,
            sku: '',
            taxable: true,
            title: 'Default',
            weight_unit: 'g',
            weight: 0
          }
        ]

  return {
    id: seed.id,
    vendor: seed.vendor,
    handle: seed.handle,
    url: seed.url,
    title: seed.title.trim(),
    price,
    currency: seed.currency ?? 'USD',
    storeKind: seed.storeKind,
    storeOrigin: seed.storeOrigin,
    body_html: seed.bodyHtml ?? '',
    product_type: inferCategory(seed.title, seed.productType),
    tags: seed.tags ?? [],
    created_at: created,
    published_at: created,
    updated_at: updated,
    images,
    options,
    variants
  }
}
