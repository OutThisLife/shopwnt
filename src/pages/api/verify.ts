import type { NextApiRequest, NextApiResponse } from 'next'
import { normalizeStoreId } from '~/lib/store-id'
import { verifyStore } from '~/server/adapters'
import type { VerifiedStore } from '~/server/adapters/types'

const TTL = 60 * 60_000
const cache = new Map<string, { at: number; data: VerifiedStore }>()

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

  cache.set(cacheKey, { at: Date.now(), data: result })
  cache.set(result.slug, { at: Date.now(), data: result })

  return res.status(200).json(result)
}

export default handler
