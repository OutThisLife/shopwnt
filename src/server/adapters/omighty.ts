import * as cheerio from 'cheerio'
import type { Product as IProduct } from '~/../types'
import { storeHost } from '~/lib/store-id'
import {
  HTML_HEADERS,
  makeProduct,
  parsePrice,
  resolveAssetUrl,
  safeFetch
} from './types'

const OMIGHTY_ORIGIN = 'https://o-mighty.com'
const VIEW_SIZE = 250
const MAX_PAGES = 3

/**
 * O-Mighty's CodeIgniter origin serializes User-Agent into duplicate
 * `ci_session` Set-Cookie headers and 520s behind Cloudflare on long UAs.
 * A compact UA succeeds on the first round-trip.
 */
const OMIGHTY_HEADERS: Record<string, string> = {
  ...HTML_HEADERS,
  'User-Agent': 'Mozilla/5.0'
}

const CATEGORY_LABELS: Record<string, string> = {
  NEW_PRODUCT: 'New',
  '1': 'All',
  '211': 'Tops',
  '208': 'Bottoms',
  '212': 'Dresses',
  '213': 'Sets'
}

const CATEGORY_TYPES: Record<string, string> = {
  '211': 'Tops',
  '208': 'Bottoms',
  '212': 'Dresses',
  '213': 'Sets'
}

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11
}

export const isOmightyStore = (storeId: string): boolean => {
  const host = storeHost(storeId).replace(/^www\./, '')

  return host === 'o-mighty.com'
}

/** Extract the category segment from `o-mighty.com/products/<cat>` (defaulting to NEW_PRODUCT). */
const omightySection = (storeId: string): string => {
  const slash = storeId.indexOf('/')
  const path = slash === -1 ? '' : storeId.slice(slash)
  const match = /^\/products\/([^/?#]+)/.exec(path)
  const seg = match?.[1] ?? 'NEW_PRODUCT'

  return /^new_product$/i.test(seg) ? 'NEW_PRODUCT' : seg
}

export const normalizeOmightyStoreId = (rawPath: string): string => {
  const match = /^\/products\/([^/?#]+)/.exec(rawPath)

  if (match?.[1]) {
    const seg = match[1]
    const canonicalSeg = /^new_product$/i.test(seg) ? 'NEW_PRODUCT' : seg

    return `o-mighty.com/products/${canonicalSeg}`
  }

  return 'o-mighty.com/products/NEW_PRODUCT'
}

export const omightyName = (storeId: string): string => {
  const section = omightySection(storeId)
  const label = CATEGORY_LABELS[section]

  if (label && label !== 'All') {
    return `O-Mighty · ${label}`
  }

  return 'O-Mighty'
}

/**
 * O-Mighty embeds the exact upload timestamp in its product image filenames,
 * e.g. `21_Dec_2026_23-29-00.png`. Parsing it lets O-Mighty drops interleave
 * chronologically with Shopify arrivals under "Newest".
 */
const dateFromImage = (src: string): Date | null => {
  const m = /\/(\d{1,2})_([A-Za-z]{3})_(\d{4})_(\d{2})-(\d{2})-(\d{2})\./.exec(
    src
  )

  if (!m) {
    return null
  }

  const month = MONTHS[m[2].toLowerCase()]

  if (month === undefined) {
    return null
  }

  const d = new Date(
    Date.UTC(
      Number(m[3]),
      month,
      Number(m[1]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6])
    )
  )

  return Number.isFinite(d.getTime()) ? d : null
}

/** Strip O-Mighty's random `?dummy=...` cache-buster so images stay cacheable. */
const cleanOmightyImage = (raw: string | undefined): string | null => {
  const resolved = resolveAssetUrl(raw, OMIGHTY_ORIGIN)

  if (!resolved) {
    return null
  }

  try {
    const u = new URL(resolved)

    u.searchParams.delete('dummy')

    return u.toString()
  } catch {
    return resolved
  }
}

const parseListingPage = (
  html: string,
  storeId: string,
  section: string
): { items: IProduct[]; maxPage: number } => {
  // Strip HTML comments first: O-Mighty leaves a commented-out duplicate <img>
  // right above the live <img> inside each `.item` card.
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '')
  const $ = cheerio.load(cleaned)
  const items: IProduct[] = []
  const explicitType = CATEGORY_TYPES[section]

  $('#product_container .item').each((_, el) => {
    const card = $(el)
    const link = card.find('a[href*="/products/"]').first()
    const href = link.attr('href')?.trim()

    if (!href) {
      return
    }

    const idMatch = /\/(\d+)\/?$/.exec(href)
    const id = idMatch?.[1]

    if (!id) {
      return
    }

    const url = resolveAssetUrl(href, OMIGHTY_ORIGIN)

    if (!url) {
      return
    }

    const imgSrc = cleanOmightyImage(
      card.find('img.image, img').first().attr('src')
    )
    const cells = card.find('table.products_listing_title td')

    let title = ''
    let priceRaw = ''

    cells.each((__, td) => {
      const text = $(td).text().replace(/\s+/g, ' ').trim()

      if (!text) {
        return
      }

      if (/\d+(?:\.\d{1,2})?\s*(?:USD|SGD|\$)/i.test(text)) {
        priceRaw = text
      } else if (!title) {
        title = text
      }
    })

    if (!title) {
      title = card.text().replace(/\s+/g, ' ').trim()
    }

    if (!title || !imgSrc) {
      return
    }

    const cardText = card.text().toLowerCase()
    const soldOut =
      cardText.includes('sold out') ||
      card.find('img[src*="sold" i]').length > 0

    const createdAt = dateFromImage(imgSrc)

    items.push(
      makeProduct({
        id,
        vendor: storeId,
        handle: id,
        title,
        url,
        price: parsePrice(priceRaw),
        currency: 'USD',
        storeKind: 'omighty',
        storeOrigin: OMIGHTY_ORIGIN,
        images: [imgSrc],
        productType: explicitType,
        available: !soldOut,
        createdAt
      })
    )
  })

  // Discover total page count from pagination links (`?page=N&view=...`).
  let maxPage = 1

  $('a[href*="page="]').each((_, a) => {
    const href = $(a).attr('href') ?? ''
    const m = /[?&]page=(\d+)/.exec(href)

    if (m) {
      maxPage = Math.max(maxPage, Number(m[1]))
    }
  })

  return { items, maxPage }
}

export const fetchOmightyCatalog = async (
  storeId: string
): Promise<IProduct[]> => {
  const section = omightySection(storeId)
  const pageUrl = (n: number) =>
    `${OMIGHTY_ORIGIN}/products/${encodeURIComponent(section)}/?page=${n}&view=${VIEW_SIZE}`

  const firstRes = await safeFetch(pageUrl(1), {
    headers: OMIGHTY_HEADERS,
    timeoutMs: 12_000,
    retries: 2
  })

  if (!firstRes.ok) {
    throw new Error(`Could not read O-Mighty catalog (HTTP ${firstRes.status})`)
  }

  const first = parseListingPage(await firstRes.text(), storeId, section)
  const seen = new Set(first.items.map(i => i.id))
  const all = [...first.items]

  const pagesToFetch = Math.min(first.maxPage, MAX_PAGES)

  if (pagesToFetch > 1) {
    const rest = await Promise.all(
      Array.from({ length: pagesToFetch - 1 }, (_, i) => i + 2).map(
        async pageNum => {
          try {
            const res = await safeFetch(pageUrl(pageNum), {
              headers: OMIGHTY_HEADERS,
              timeoutMs: 12_000,
              retries: 1
            })

            if (!res.ok) {
              return []
            }

            return parseListingPage(await res.text(), storeId, section).items
          } catch {
            return []
          }
        }
      )
    )

    for (const batch of rest) {
      for (const item of batch) {
        if (!seen.has(item.id)) {
          seen.add(item.id)
          all.push(item)
        }
      }
    }
  }

  return all
}

export interface OmightyInspectResult {
  origin: string
  handle: string
  title: string
  productUrl: string
  variants: {
    id: number
    title: string
    price: number
    available: boolean
    availableCount: number | null
    inventoryQuantity: number | null
    usWarehouse: boolean | null
    hidden: boolean
    cartUrl: string
  }[]
}

/** Parse an O-Mighty product detail page for the Variant Inspector. */
export const inspectOmightyProduct = async (
  rawUrl: string
): Promise<OmightyInspectResult | null> => {
  const res = await safeFetch(rawUrl, {
    headers: OMIGHTY_HEADERS,
    timeoutMs: 10_000,
    retries: 1
  })

  if (!res.ok) {
    return null
  }

  const html = (await res.text()).replace(/<!--[\s\S]*?-->/g, '')
  const $ = cheerio.load(html)
  const ogTitle =
    $('meta[property="og:title"]')
      .attr('content')
      ?.replace(/^SWEET LORD O'MIGHTY!\s*/i, '')
      .trim() ?? ''

  $('script, style, noscript').remove()
  const priceText =
    $('#productDetailForm').text().replace(/\s+/g, ' ') || $('body').text()
  const priceMatch = /(\d+(?:\.\d{1,2})?)\s*USD/i.exec(priceText)
  const priceCents = Math.round(Number.parseFloat(priceMatch?.[1] ?? '0') * 100)

  const handleMatch = /\/(\d+)\/?$/.exec(new URL(rawUrl).pathname)
  const handle = handleMatch?.[1] ?? 'item'
  const baseId = Number(handle) || 1

  const sizes: string[] = []

  $('#dropdown_size option, select[name="size"] option').each((_, opt) => {
    const label = $(opt).text().trim()

    if (label && !/^select/i.test(label)) {
      sizes.push(label)
    }
  })

  const soldOut = /sold out/i.test($('#add_status').text())
  const labels = sizes.length ? sizes : ['One Size']

  return {
    origin: OMIGHTY_ORIGIN,
    handle,
    title: ogTitle || `O-Mighty #${handle}`,
    productUrl: rawUrl,
    variants: labels.map((label, idx) => ({
      id: baseId * 100 + idx,
      title: label,
      price: priceCents,
      available: !soldOut,
      availableCount: null,
      inventoryQuantity: null,
      usWarehouse: null,
      hidden: false,
      cartUrl: rawUrl
    }))
  }
}
