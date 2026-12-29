import { unstable_cache } from 'next/cache'
import type {
  CanonicalCategory,
  CanonicalColor,
  CompactProduct
} from '~/lib/catalog-types'
import { CANONICAL_CATEGORIES, CANONICAL_COLORS } from './taxonomy'

interface EnrichmentPatch {
  id: string
  category: CanonicalCategory | null
  colorFamily: CanonicalColor | null
}

const VALID_CATEGORIES = new Set<string>(CANONICAL_CATEGORIES)
const VALID_COLORS = new Set<string>(CANONICAL_COLORS)

const MAX_ITEMS_PER_BATCH = 40

const callTinyModel = async (
  items: { id: string; title: string; needCategory: boolean; needColor: boolean }[]
): Promise<EnrichmentPatch[]> => {
  const geminiKey = process.env.GEMINI_API_KEY
  const openaiKey = process.env.OPENAI_API_KEY

  if (!geminiKey && !openaiKey) {
    return []
  }

  const prompt = [
    'Classify each fashion product into canonical category and colorFamily.',
    `Allowed categories: ${CANONICAL_CATEGORIES.join(', ')} (or null).`,
    `Allowed colorFamily: ${CANONICAL_COLORS.join(', ')} (or null).`,
    'Return strict JSON array: [{"id":"...","category":string|null,"colorFamily":string|null}]',
    `Items: ${JSON.stringify(items)}`
  ].join('\n')

  try {
    let rawText = ''

    if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-lite:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0,
              responseMimeType: 'application/json'
            }
          }),
          signal: AbortSignal.timeout(4_500)
        }
      )

      if (!res.ok) return []
      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
      }
      rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
    } else if (openaiKey) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: 'Return {"items":[...]} with strict JSON.'
            },
            { role: 'user', content: prompt }
          ]
        }),
        signal: AbortSignal.timeout(4_500)
      })

      if (!res.ok) return []
      const json = (await res.json()) as {
        choices?: { message?: { content?: string } }[]
      }
      rawText = json.choices?.[0]?.message?.content ?? ''
    }

    if (!rawText) return []

    const parsed = JSON.parse(rawText) as
      | EnrichmentPatch[]
      | { items?: EnrichmentPatch[] }
    const arr = Array.isArray(parsed) ? parsed : (parsed.items ?? [])

    return arr
      .filter(p => p && typeof p.id === 'string')
      .map(p => ({
        id: p.id,
        category:
          p.category && VALID_CATEGORIES.has(p.category)
            ? (p.category as CanonicalCategory)
            : null,
        colorFamily:
          p.colorFamily && VALID_COLORS.has(p.colorFamily)
            ? (p.colorFamily as CanonicalColor)
            : null
      }))
  } catch {
    return []
  }
}

const cachedEnrichBatch = unstable_cache(
  async (
    _storeId: string,
    payloadJson: string
  ): Promise<EnrichmentPatch[]> => {
    const items = JSON.parse(payloadJson) as {
      id: string
      title: string
      needCategory: boolean
      needColor: boolean
    }[]
    return callTinyModel(items)
  },
  ['catalog-ai-enrich-v1'],
  { revalidate: 86_400 }
)

/**
 * Optional zero-breakage tiny-model enrichment hook.
 * When neither GEMINI_API_KEY nor OPENAI_API_KEY is configured, immediately
 * no-ops at $0 so catalog normalization remains 100% deterministic.
 */
export const enrichUntypedProducts = async (
  storeId: string,
  items: CompactProduct[]
): Promise<CompactProduct[]> => {
  if (!process.env.GEMINI_API_KEY && !process.env.OPENAI_API_KEY) {
    return items
  }

  const missing = items
    .filter(item => item.category === null || item.colorFamily === null)
    .slice(0, MAX_ITEMS_PER_BATCH)
    .map(item => ({
      id: item.id,
      title: item.title,
      needCategory: item.category === null,
      needColor: item.colorFamily === null
    }))

  if (!missing.length) {
    return items
  }

  try {
    const patches = await cachedEnrichBatch(storeId, JSON.stringify(missing))
    if (!patches.length) return items

    const byId = new Map(patches.map(p => [p.id, p]))
    return items.map(item => {
      const patch = byId.get(item.id)
      if (!patch) return item
      const category = item.category ?? patch.category
      const colorFamily = item.colorFamily ?? patch.colorFamily
      return {
        ...item,
        category,
        colorFamily,
        searchHay: [
          item.searchHay,
          category && !item.category ? category.toLowerCase() : '',
          colorFamily && !item.colorFamily ? colorFamily.toLowerCase() : ''
        ]
          .filter(Boolean)
          .join(' ')
      }
    })
  } catch {
    return items
  }
}
