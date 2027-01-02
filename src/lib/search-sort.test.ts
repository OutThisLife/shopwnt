import { describe, expect, it } from 'vitest'
import { parseSearchSort as parse } from './search-sort'

describe('parseSearchSort', () => {
  it('sorts on a whole word, wherever it is', () => {
    expect(parse('priciest')).toEqual({
      sort: 'price_desc',
      offers: [],
      rest: ''
    })
    expect(parse('cheapest lace xs')).toMatchObject({
      sort: 'price_asc',
      rest: 'lace xs'
    })
    expect(parse('fleur:lace newest')).toMatchObject({
      sort: 'newest',
      rest: 'fleur:lace'
    })
  })

  it('forgives slang and typos', () => {
    for (const raw of ['onesie pricy', 'onesie pricest', 'bougie onesie'])
      expect(parse(raw)).toMatchObject({ sort: 'price_desc', rest: 'onesie' })
    expect(parse('chepest').sort).toBe('price_asc')
  })

  it('offers sorts while a word is still being typed', () => {
    expect(parse('lace pric')).toEqual({
      sort: null,
      offers: ['price_desc', 'price_asc'],
      rest: 'lace'
    })
  })

  it('leaves everything else alone', () => {
    for (const raw of ['print', 'latex', 'cherry dress', 'https://x.com/a'])
      expect(parse(raw)).toEqual({ sort: null, offers: [], rest: raw })
  })
})
