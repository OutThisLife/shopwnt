import { describe, expect, it } from 'vitest'
import { parseSearchScope } from './search-scope'

const names = {
  fleurdumal: 'Fleur du Mal',
  'for-love-lemons': 'For Love & Lemons',
  loveshackfancy: 'LoveShackFancy',
  moeflavorshop: 'MOEFLAVOR'
}
const slugs = Object.keys(names)
const parse = (raw: string) => parseSearchScope(raw, slugs, names)

describe('parseSearchScope', () => {
  it('finds a brand by name, slug or the start of either', () => {
    for (const s of ['fleurdumal', 'Fleur du Mal', 'fleur'])
      expect(parse(`${s}: lace xs`)).toEqual({
        slugs: ['fleurdumal'],
        terms: 'lace xs'
      })
    expect(parse('fluer:').slugs).toEqual(['fleurdumal'])
    expect(parse('moeflavor:').slugs).toEqual(['moeflavorshop'])
  })

  it('prefers the closest kind of match', () => {
    expect(parse('love:x').slugs).toEqual(['loveshackfancy'])
    expect(parse('lemons:x').slugs).toEqual(['for-love-lemons'])
    expect(parse('f:x').slugs).toEqual(['fleurdumal', 'for-love-lemons'])
  })

  it('looks everywhere with all:', () => {
    expect(parse('all:choker')).toEqual({ slugs, terms: 'choker' })
  })

  it('leaves ordinary words and links alone', () => {
    for (const raw of ['pink dress', 'https://x.com/a', ':lace', 'nope:lace'])
      expect(parse(raw)).toEqual({ slugs: null, terms: raw })
  })
})
