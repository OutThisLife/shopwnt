import { slips } from './search-words'
import { storeDisplayLabel } from './store-id'

/** `brand:words` looks in that brand, `all:words` in every one, on or off. */
export interface SearchScope {
  /** Brands to look in, or null for whichever are switched on. */
  slugs: string[] | null
  terms: string
}

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** What to type before the colon for a brand. */
export const scopeKey = (slug: string, name?: string): string =>
  squash(name ?? storeDisplayLabel(slug))

export const parseSearchScope = (
  raw: string,
  slugs: string[],
  names: Record<string, string>
): SearchScope => {
  const at = raw.indexOf(':')
  const scope = at > 0 && raw[at + 1] !== '/' ? squash(raw.slice(0, at)) : ''
  const terms = raw.slice(at + 1).trim()

  if (!scope) return { slugs: null, terms: raw.trim() }
  if (scope === 'all') return { slugs, terms }

  const keys = slugs.map(slug => [scopeKey(slug, names[slug]), squash(slug)])
  const find = (test: (key: string) => boolean) =>
    slugs.filter((_, i) => keys[i].some(test))

  // The closest kind of match wins, so a full name never drags in others.
  for (const hits of [
    find(k => k === scope),
    find(k => k.startsWith(scope)),
    find(k => k.includes(scope)),
    find(k => scope.length > 3 && slips(k.slice(0, scope.length), scope) < 2)
  ]) {
    if (hits.length) return { slugs: hits, terms }
  }

  return { slugs: null, terms: raw.trim() }
}
