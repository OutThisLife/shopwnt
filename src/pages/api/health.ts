import type { NextApiRequest, NextApiResponse } from 'next'
import { isValidStoreId, normalizeStoreId } from '~/lib/store-id'
import { checkStoreHealth } from '~/server/adapters'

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

  if (!keys.length || keys.some(k => !isValidStoreId(normalizeStoreId(k)))) {
    return res.status(400).json({ error: 'Invalid store identifier(s).' })
  }

  const pairs = await Promise.all(
    keys.map(async key => [key, await checkStoreHealth(key)] as const)
  )

  res.status(200).json({ results: Object.fromEntries(pairs) })
}

export default handler
