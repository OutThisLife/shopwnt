import type { NextApiRequest, NextApiResponse } from 'next'
import { normalizeStoreId } from '~/lib/store-id'
import { verifyStore } from '~/server/adapters'
import type { VerifiedStore } from '~/server/adapters/types'

const TTL = 60 * 60_000
const MAX_CACHE = 256
const cache = new Map<string, { at: number; data: VerifiedStore }>()

const setCache = (key: string, data: VerifiedStore) => {
  cache.delete(key)
  cache.set(key, { at: Date.now(), data })
  if (cache.size > MAX_CACHE) {
    cache.delete(cache.keys().next().value!)
  }
}

const handler = async (
  req: NextApiRequest,
  res: NextApiResponse<VerifiedStore | { error: string }>
) => {
  const raw = String(req.query?.u ?? '').trim()

  if (!raw) {
    return res
      .status(400)
      .json({ error: 'Enter a store domain or any URL from the store.' })
  }

  const cacheKey = normalizeStoreId(raw) || raw.toLowerCase()
  const hit = cache.get(cacheKey)

  if (hit && Date.now() - hit.at < TTL) {
    return res.status(200).json(hit.data)
  }

  const result = await verifyStore(raw)

  if ('error' in result) {
    return res.status(result.status).json({ error: result.error })
  }

  setCache(cacheKey, result)
  setCache(result.slug, result)

  return res.status(200).json(result)
}

export default handler
