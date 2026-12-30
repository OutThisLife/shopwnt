import { NextResponse, type NextRequest } from 'next/server'
import { isValidStoreId, normalizeStoreId } from '~/lib/store-id'
import { CATALOG_TTL_MS, fetchCompactStoreCatalog } from '~/server/adapters'

export const maxDuration = 30

const CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=60, stale-while-revalidate=60',
  'Vercel-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60'
} as const

/** Next hands back an expired catalog while it refreshes; don't cache that copy. */
const cacheHeaders = (fetchedAt: number): Record<string, string> =>
  Date.now() - fetchedAt > CATALOG_TTL_MS
    ? { 'Cache-Control': 'no-store' }
    : CACHE_HEADERS

const stripWeak = (tag: string): string =>
  tag.trim().replace(/^W\//i, '').trim()

const etagMatches = (ifNoneMatch: string | null, currentEtag: string): boolean => {
  if (!ifNoneMatch) return false
  const target = stripWeak(currentEtag)
  return ifNoneMatch.split(',').some(part => {
    const cleaned = part.trim()
    return cleaned === '*' || stripWeak(cleaned) === target
  })
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('id')?.trim() ?? ''
  const storeId = normalizeStoreId(raw)

  if (!storeId || !isValidStoreId(storeId)) {
    return NextResponse.json(
      { error: 'Missing or invalid store id.' },
      { status: 400 }
    )
  }

  try {
    const catalog = await fetchCompactStoreCatalog(storeId)
    const ifNoneMatch = req.headers.get('if-none-match')

    if (etagMatches(ifNoneMatch, catalog.etag)) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ...cacheHeaders(catalog.fetchedAt),
          ETag: catalog.etag
        }
      })
    }

    return NextResponse.json(catalog, {
      status: 200,
      headers: {
        ...cacheHeaders(catalog.fetchedAt),
        ETag: catalog.etag
      }
    })
  } catch (err) {
    const message =
      err instanceof Error ? err.message : `Could not load catalog for ${storeId}`

    return NextResponse.json({ error: message }, { status: 502 })
  }
}
