import type { NextApiRequest, NextApiResponse } from 'next'
import { isValidStoreId, normalizeStoreId } from '~/lib/store-id'
import { checkStoreHealth } from '~/server/adapters'

const TTL = 5 * 60_000
const MAX_CACHE = 256
const cache = new Map<string, { at: number; ok: boolean }>()

const cachedHealth = async (key: string): Promise<boolean> => {
  const norm = normalizeStoreId(key)

  if (!norm || !isValidStoreId(norm)) {
    return false
  }

  const hit = cache.get(norm)

  if (hit && Date.now() - hit.at < TTL) {
    return hit.ok
  }

  const ok = await checkStoreHealth(norm)

  cache.delete(norm)
  cache.set(norm, { at: Date.now(), ok })
  if (cache.size > MAX_CACHE) {
    cache.delete(cache.keys().next().value!)
  }

  return ok
}

const handler = async (
  req: NextApiRequest,
  res: NextApiResponse<{ results: Record<string, boolean> } | { error: string }>
) => {
  const raw = String(req.query.slugs ?? req.query.slug ?? '').trim()

  if (!raw) {
    return res.status(400).json({ error: 'Missing store identifier(s).' })
  }

  const keys = [
    ...new Set(
      raw
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    )
  ]

  if (!keys.length) {
    return res.status(400).json({ error: 'Invalid store identifier(s).' })
  }

  const pairs = await Promise.all(
    keys.map(async key => [key, await cachedHealth(key)] as const)
  )

  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
  res.setHeader(
    'Vercel-CDN-Cache-Control',
    'public, s-maxage=300, stale-while-revalidate=600'
  )
  res.status(200).json({ results: Object.fromEntries(pairs) })
}

export default handler
