import { describe, expect, it } from 'vitest'
import { buildLexicon, readSearch, wordTest } from './search-words'

const lexicon = buildLexicon([
  'lace corset top',
  'velvet corset',
  'lace bodysuit',
  'bodysuit romper'
])
const known = new Set(['pink', 'dress', 'under', 'onesie'])
const read = (raw: string) => readSearch(raw, lexicon, known)

describe('readSearch', () => {
  it('fixes typos', () => {
    expect(read('pnik dresss')).toEqual({ text: 'pink dress', corrected: true })
    expect(read('dres').text).toBe('dress')
    expect(read('crset').text).toBe('corset')
    expect(read('onsie').text).toBe('onesie')
  })

  it('drops chatter and words nothing has', () => {
    expect(read('want something lace under like 50 bucks').text).toBe(
      'lace under 50'
    )
    expect(read('lace qwfpg').text).toBe('lace')
  })

  it('leaves real, half typed and hopeless words alone', () => {
    for (const raw of ['corsets', 'bodys', 'qwfpg', 'sexy'])
      expect(read(raw)).toEqual({ text: raw, corrected: false })
  })
})

describe('wordTest', () => {
  it('knows what shops call it', () => {
    expect(wordTest('onesies')('lace bodysuit')).toBe(true)
    expect(wordTest('kitty')('latex catsuit')).toBe(false)
    expect(wordTest('sparkly')('sequined mini')).toBe(true)
    expect(wordTest('bodysuit')('romper')).toBe(false)
  })
})
