import type { NextApiRequest, NextApiResponse } from 'next'
import { isValidStoreId, normalizeStoreId } from '~/lib/store-id'
import { fetchStoreName } from '~/server/adapters'

const TTL = 24 * 60 * 60_000
const cache = new Map<string, { at: number; name: string }>()

const handler = async (
  req: NextApiRequest,
  res: NextApiResponse<{ name: string } | { error: string }>
) => {
  const raw = String(req.query.slug ?? '').trim()
  const storeId = normalizeStoreId(raw)

  if (!storeId || !isValidStoreId(storeId)) {
    return res.status(400).json({ error: 'Invalid store identifier.' })
  }

  const setEdgeCache = () => {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
    res.setHeader(
      'Vercel-CDN-Cache-Control',
      'public, s-maxage=3600, stale-while-revalidate=86400'
    )
  }

  const hit = cache.get(storeId)

  if (hit && Date.now() - hit.at < TTL) {
    setEdgeCache()

    return res.status(200).json({ name: hit.name })
  }

  try {
    const name = await fetchStoreName(storeId)

    if (!name) {
      return res.status(404).json({ error: 'Store name unavailable.' })
    }

    cache.set(storeId, { at: Date.now(), name })
    setEdgeCache()

    return res.status(200).json({ name })
  } catch {
    return res.status(502).json({ error: 'Store name unavailable.' })
  }
}

export default handler
