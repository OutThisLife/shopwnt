import { NextResponse, type NextRequest } from 'next/server'
import type { CanonicalCategory, CompactProduct } from '~/lib/catalog-types'
import { isValidStoreId, normalizeStoreId } from '~/lib/store-id'
import { fetchCompactStoreCatalog } from '~/server/adapters'

export const maxDuration = 30

/** Long, so a brand keeps its photo while she learns where it is. */
const CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
  'Vercel-CDN-Cache-Control':
    'public, s-maxage=86400, stale-while-revalidate=604800'
} as const

const RECENT = 60
const SMALL: (CanonicalCategory | null)[] = ['Accessories', 'Bags', 'Shoes', null]

/** The priciest of the newest clothes, which is nearly always a whole look. */
const coverOf = (items: CompactProduct[]): string | null => {
  const looks = items.filter(
    p =>
      p.available &&
      p.images.length > 1 &&
      !SMALL.includes(p.category) &&
      // Shown as a collage of everything in them.
      !/\b(?:bundle|pack)\b/i.test(p.title)
  )
  const [best] = (looks.length ? looks : items.filter(p => p.images.length))
    .toSorted((a, b) => b.arrivedSec - a.arrivedSec)
    .slice(0, RECENT)
    .sort((a, b) => b.priceCents - a.priceCents)

  return best?.images[0] ?? null
}

export async function GET(req: NextRequest) {
  const storeId = normalizeStoreId(req.nextUrl.searchParams.get('id') ?? '')

  if (!storeId || !isValidStoreId(storeId)) {
    return NextResponse.json(
      { error: 'Missing or invalid store id.' },
      { status: 400 }
    )
  }

  try {
    const { items } = await fetchCompactStoreCatalog(storeId)
    return NextResponse.json(coverOf(items), { headers: CACHE_HEADERS })
  } catch {
    return NextResponse.json(
      { error: `Could not load a photo for ${storeId}` },
      { status: 502 }
    )
  }
}
