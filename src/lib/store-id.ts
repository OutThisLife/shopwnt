const SHOPIFY_SLUG = /^[a-z0-9][a-z0-9-]*$/

interface OriginLike {
  readonly opaque: boolean
  isSameOrigin(other: OriginLike): boolean
  isSameSite(other: OriginLike): boolean
}

interface OriginConstructor {
  from(value: unknown): OriginLike
}

const getOriginCtor = (): OriginConstructor | null => {
  const ctor = (globalThis as { Origin?: OriginConstructor }).Origin

  return ctor && typeof ctor.from === 'function' ? ctor : null
}

/**
 * Block loopback, private, link-local, and non-public hosts before the server
 * ever opens an outbound request to a user-supplied store URL.
 */
export const isPublicHost = (rawHost: string): boolean => {
  const host = rawHost.trim().toLowerCase().replace(/\.+$/, '')

  if (!host || !host.includes('.') || host.length > 253) {
    return false
  }

  // Reject IPv6 literals and malformed bracketed hosts.
  if (host.includes(':') || host.includes('[') || host.includes(']')) {
    return false
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host.endsWith('.lan')
  ) {
    return false
  }

  // Reject raw IPv4 literals — real storefronts live on public domains, and
  // disallowing numeric IPs avoids every private/metadata/CGNAT bypass shape.
  if (/^\d+(?:\.\d+){0,3}$/.test(host)) {
    return false
  }

  const labels = host.split('.')
  const tld = labels.at(-1) ?? ''

  if (tld.length < 2 || !/^[a-z0-9-]+$/.test(tld) || /^\d+$/.test(tld)) {
    return false
  }

  return labels.every(
    label =>
      label.length > 0 &&
      label.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)
  )
}

/**
 * Parse a user-supplied domain or full URL into a normalized HTTPS/HTTP URL.
 * Rejects non-web schemes, credentials, opaque origins, and private hosts.
 */
export const parseStoreUrl = (raw: string): URL | null => {
  const trimmed = raw.trim()

  if (!trimmed || /\s/.test(trimmed)) {
    return null
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)

  if (hasScheme && !/^https?:\/\//i.test(trimmed)) {
    return null
  }

  const candidate = hasScheme
    ? trimmed
    : trimmed.startsWith('//')
      ? `https:${trimmed}`
      : `https://${trimmed}`

  try {
    const url = new URL(candidate)

    if (
      (url.protocol !== 'https:' && url.protocol !== 'http:') ||
      url.origin === 'null' ||
      url.username ||
      url.password ||
      (url.port && url.port !== '80' && url.port !== '443') ||
      !isPublicHost(url.hostname)
    ) {
      return null
    }

    return url
  } catch {
    return null
  }
}

/**
 * Spec-compliant same-origin check using the Origin API when available, with a
 * safe URL fallback that rejects opaque "null" origins.
 */
export const isSameStoreOrigin = (
  candidate: string,
  reference: string
): boolean => {
  try {
    const OriginCtor = getOriginCtor()

    if (OriginCtor) {
      const a = OriginCtor.from(candidate)
      const b = OriginCtor.from(reference)

      return !a.opaque && !b.opaque && a.isSameOrigin(b)
    }

    const a = new URL(candidate)
    const b = new URL(reference)

    return a.origin !== 'null' && a.origin === b.origin
  } catch {
    return false
  }
}

/**
 * Schemeful same-site check using the Origin API's Public Suffix List when
 * available, falling back to exact-or-subdomain match on the reference host.
 */
export const isSameStoreSite = (
  candidate: string,
  reference: string
): boolean => {
  try {
    const OriginCtor = getOriginCtor()

    if (OriginCtor) {
      const a = OriginCtor.from(candidate)
      const b = OriginCtor.from(reference)

      return !a.opaque && !b.opaque && a.isSameSite(b)
    }

    const a = new URL(candidate)
    const b = new URL(reference)

    if (
      a.origin === 'null' ||
      b.origin === 'null' ||
      a.protocol !== b.protocol
    ) {
      return false
    }

    const hostA = a.hostname.replace(/^www\./, '')
    const hostB = b.hostname.replace(/^www\./, '')

    return (
      hostA === hostB ||
      hostA.endsWith(`.${hostB}`) ||
      hostB.endsWith(`.${hostA}`)
    )
  } catch {
    return false
  }
}

/** Bare Shopify store slug (legacy & canonical Shopify key), e.g. `fleurdumal`. */
export const isShopifySlug = (id: string): boolean =>
  SHOPIFY_SLUG.test(id.trim().toLowerCase()) &&
  !id.includes('.') &&
  !id.includes('/')

/**
 * Canonical store key.
 * - Bare Shopify slugs stay lowercase (`fleurdumal`, `nj-boutique-official`).
 * - Web stores normalize to `hostname` or `hostname/path` with lowercase host
 *   and case-preserved path (important for case-sensitive routes like
 *   `o-mighty.com/products/NEW_PRODUCT`).
 */
export const normalizeStoreId = (raw: string): string => {
  const trimmed = raw.trim()

  if (!trimmed) {
    return ''
  }

  if (!trimmed.includes('.') && !trimmed.includes('/')) {
    const slug = trimmed.toLowerCase()

    return SHOPIFY_SLUG.test(slug) ? slug : ''
  }

  const url = parseStoreUrl(trimmed)

  if (!url) {
    return ''
  }

  const host = url.hostname.toLowerCase().replace(/\.+$/, '')
  const path = url.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '')

  if (path.includes(',')) {
    return ''
  }

  return path && path !== '/' ? `${host}${path}` : host
}

export const isWebStoreId = (id: string): boolean => {
  const trimmed = id.trim()

  return (
    trimmed.includes('.') &&
    !trimmed.includes(',') &&
    !/\s/.test(trimmed) &&
    parseStoreUrl(trimmed) !== null
  )
}

export const isValidStoreId = (id: string): boolean =>
  isShopifySlug(id) || isWebStoreId(id)

/** Extract the normalized hostname for either a bare slug or a full URL. */
export const storeHost = (raw: string): string => {
  const trimmed = raw.trim()

  if (!trimmed) {
    return ''
  }

  const parsed = parseStoreUrl(trimmed)

  if (parsed) {
    return parsed.hostname.toLowerCase().replace(/\.+$/, '')
  }

  return trimmed
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/^\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/\.+$/, '')
    .toLowerCase()
}

export const storeEntryUrl = (id: string): string => {
  if (isShopifySlug(id)) {
    return `https://${id.trim().toLowerCase()}.myshopify.com`
  }

  const normalized = normalizeStoreId(id)

  return `https://${normalized}`
}

export const storeOrigin = (id: string): string => {
  if (isShopifySlug(id)) {
    return `https://${id.trim().toLowerCase()}.myshopify.com`
  }

  return `https://${storeHost(id)}`
}

const titleCase = (s: string) =>
  s
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(w => w[0]?.toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')

const GENERIC_SEGMENTS = new Set([
  'products',
  'product',
  'collections',
  'collection',
  'shop',
  'store',
  'catalog',
  'catalogue',
  'category',
  'categories',
  'pages',
  'en',
  'us',
  'en-us'
])

/** Shop titles often carry a tagline: "MOEFLAVOR - Japanese-Inspired…". */
export const shortStoreName = (name: string): string =>
  name.split(/\s+[-–—|]\s+|:\s/)[0].trim() || name

/** Friendly display label when no live storefront title is cached yet. */
export const storeDisplayLabel = (id: string): string => {
  if (isShopifySlug(id)) {
    return titleCase(id)
  }

  const normalized = normalizeStoreId(id)

  if (!normalized) {
    return id.trim()
  }

  const slash = normalized.indexOf('/')
  const host = (slash === -1 ? normalized : normalized.slice(0, slash)).replace(
    /^www\./,
    ''
  )
  const path = slash === -1 ? '' : normalized.slice(slash + 1)

  const brandPart = host.split('.')[0] ?? host
  const brand = brandPart.includes('-')
    ? brandPart
        .split('-')
        .map(w => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join('-')
    : titleCase(brandPart)

  if (!path) {
    return brand
  }

  const segments = path.split('/').filter(Boolean)
  const meaningful = [...segments]
    .reverse()
    .find(seg => !GENERIC_SEGMENTS.has(seg.toLowerCase()) && !/^\d+$/.test(seg))

  if (!meaningful) {
    return brand
  }

  const section = titleCase(
    meaningful.replace(/_product$/i, '').replace(/^new_?/i, 'New ')
  ).trim()

  return section && section.toLowerCase() !== brand.toLowerCase()
    ? `${brand} · ${section}`
    : brand
}

/** True only for Shopify CDN images that support `?width=...` resizing. */
export const isShopifyCdnUrl = (src: string): boolean => {
  try {
    const u = new URL(src)
    const host = u.hostname.toLowerCase()

    return (
      host === 'cdn.shopify.com' ||
      host.endsWith('.shopify.com') ||
      host.endsWith('.myshopify.com') ||
      u.pathname.includes('/cdn/shop/')
    )
  } catch {
    return false
  }
}
