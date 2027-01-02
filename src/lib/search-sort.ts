import type { SortId } from './atoms'
import { slips } from './search-words'

/** Words that sort as soon as they're typed. */
const SORTS: Record<string, SortId> = {
  newest: 'newest',
  latest: 'newest',
  updated: 'updated',
  oldest: 'oldest',
  cheapest: 'price_asc',
  cheap: 'price_asc',
  cheapo: 'price_asc',
  cheep: 'price_asc',
  chaep: 'price_asc',
  broke: 'price_asc',
  budget: 'price_asc',
  priciest: 'price_desc',
  pricey: 'price_desc',
  pricy: 'price_desc',
  expensive: 'price_desc',
  spendy: 'price_desc',
  bougie: 'price_desc',
  boujee: 'price_desc'
}

/** Nothing she'd shop for is a slip away from these. */
const FORGIVING = [
  'newest',
  'latest',
  'updated',
  'oldest',
  'cheapest',
  'priciest',
  'expensive'
]

const sortOf = (word: string): SortId | undefined => {
  const meant = FORGIVING.find(
    w =>
      w[0] === word[0] &&
      word.length > 4 &&
      slips(w, word) <= (word.length < 7 ? 1 : 2)
  )

  return SORTS[word] ?? (meant && SORTS[meant])
}

/** Words that could mean more than one, so they only offer. */
const OFFERS: Record<string, SortId[]> = {
  price: ['price_asc', 'price_desc'],
  sort: ['newest', 'updated', 'oldest', 'price_asc', 'price_desc']
}

const WORDS = [
  ...Object.entries(SORTS).map(([word, id]) => [word, [id]] as const),
  ...Object.entries(OFFERS)
]

export interface SortSearch {
  sort: SortId | null
  /** Sorts the word being typed could still turn into. */
  offers: SortId[]
  /** The search without any of that. */
  rest: string
}

/** Pulls the sort out of a search: "lace cheapest", "fleur: priciest". */
export const parseSearchSort = (raw: string): SortSearch => {
  const at = raw.indexOf(':') + 1
  let sort: SortId | null = null

  const words = raw
    .slice(at)
    .split(/\s+/)
    .filter(word => {
      const hit = sortOf(word.toLowerCase())
      sort = hit ?? sort
      return !hit
    })

  const typing = words.at(-1)?.toLowerCase() ?? ''
  const offers =
    typing.length < 3
      ? []
      : [
          ...new Set(
            WORDS.flatMap(([word, ids]) => (word.startsWith(typing) ? ids : []))
          )
        ]

  return {
    sort,
    offers,
    rest: (
      raw.slice(0, at) + (offers.length ? words.slice(0, -1) : words).join(' ')
    ).trim()
  }
}
