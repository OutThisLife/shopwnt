import { describe, expect, it } from 'vitest'
import {
  APPAREL_EQUIV,
  COLOR_OPTION_RE,
  SIZE_OPTION_RE,
  compareCanonicalSizes,
  expandEquivalentSizes,
  looksLikeSizeValues,
  parseSize,
  sizeKey
} from './sizes'

describe('option-axis matchers', () => {
  it('matches expanded Size option names', () => {
    for (const name of [
      'Size',
      'Sizes',
      'US Size',
      'UK Size',
      'EU Size',
      'Womens Size',
      'Shoe Size',
      'Bra Size',
      'Waist Size',
      'Jeans Size',
      'Product Size',
      'Apparel (Size)'
    ]) {
      expect(SIZE_OPTION_RE.test(name), name).toBe(true)
    }
    expect(SIZE_OPTION_RE.test('Color')).toBe(false)
    expect(SIZE_OPTION_RE.test('Material')).toBe(false)
  })

  it('matches expanded Color option names', () => {
    for (const name of [
      'Color',
      'Colour',
      'Colors',
      'Product Color',
      'Shade',
      'Finish',
      'Print'
    ]) {
      expect(COLOR_OPTION_RE.test(name), name).toBe(true)
    }
    expect(COLOR_OPTION_RE.test('Size')).toBe(false)
  })
})

describe('parseSize', () => {
  it('normalizes alpha sizes, spelled-out, cup-tagged, and ranges', () => {
    expect(parseSize('Small')).toEqual({ family: 'alpha', canonicalSizes: ['S'] })
    expect(parseSize('Extra Small')).toEqual({
      family: 'alpha',
      canonicalSizes: ['XS']
    })
    expect(parseSize('2XL')).toEqual({ family: 'alpha', canonicalSizes: ['XXL'] })
    expect(parseSize('SDD')).toEqual({ family: 'alpha', canonicalSizes: ['S'] })
    expect(parseSize('XS (0-2)')).toEqual({
      family: 'alpha',
      canonicalSizes: ['XS']
    })
    expect(parseSize('S/M')).toEqual({
      family: 'alpha',
      canonicalSizes: ['S', 'M']
    })
    expect(parseSize('XXS-M')).toEqual({
      family: 'alpha',
      canonicalSizes: ['XXS', 'XS', 'S', 'M']
    })
    expect(parseSize('O/S')).toEqual({
      family: 'one_size',
      canonicalSizes: ['OS']
    })
    expect(parseSize('One Size Fits All')).toEqual({
      family: 'one_size',
      canonicalSizes: ['OS']
    })
  })

  it('parses bra, dress, and waist sizes with context disambiguation', () => {
    expect(parseSize('32C')).toEqual({ family: 'bra', canonicalSizes: ['32C'] })
    expect(parseSize('34DD')).toEqual({ family: 'bra', canonicalSizes: ['34DD'] })
    expect(parseSize('32B/C')).toEqual({
      family: 'bra',
      canonicalSizes: ['32B', '32C']
    })

    expect(
      parseSize('4', { category: 'Dresses', siblingLabels: ['0', '2', '4', '6'] })
    ).toEqual({ family: 'dress_us', canonicalSizes: ['4'] })
    expect(
      parseSize('1', {
        category: 'Tops',
        siblingLabels: ['0', '1', '2', '3', '4']
      })
    ).toEqual({ family: 'alpha', canonicalSizes: ['S'] })
    expect(
      parseSize('3', {
        category: 'Dresses',
        siblingLabels: ['0', '1', '2', '3', '4']
      })
    ).toEqual({ family: 'alpha', canonicalSizes: ['L'] })
    expect(parseSize('00', { category: 'Dresses' })).toEqual({
      family: 'dress_us',
      canonicalSizes: ['00']
    })
    expect(parseSize('0-2', { category: 'Dresses' })).toEqual({
      family: 'dress_us',
      canonicalSizes: ['0', '2']
    })

    expect(
      parseSize('26', { category: 'Bottoms', title: 'Low Rise Denim Jeans' })
    ).toEqual({ family: 'waist', canonicalSizes: ['26'] })
    expect(parseSize('27x30', { category: 'Bottoms' })).toEqual({
      family: 'waist',
      canonicalSizes: ['27']
    })
  })

  it('parses US shoes, dual-gender shoes, and maps EU shoes to US', () => {
    expect(
      parseSize('7.5', { category: 'Shoes', siblingLabels: ['6', '7', '7.5', '8'] })
    ).toEqual({ family: 'shoe_us', canonicalSizes: ['7.5'] })

    expect(parseSize('6W 5M', { category: 'Shoes' })).toEqual({
      family: 'shoe_us',
      canonicalSizes: ['6']
    })

    expect(parseSize('7/8W 6/7M', { category: 'Shoes' })).toEqual({
      family: 'shoe_us',
      canonicalSizes: ['7', '8']
    })

    expect(parseSize('EU 38', { category: 'Shoes' })).toEqual({
      family: 'shoe_us',
      canonicalSizes: ['8']
    })

    expect(parseSize('37.5', { category: 'Shoes' })).toEqual({
      family: 'shoe_us',
      canonicalSizes: ['7.5']
    })

    // EU shoe runs 36..40 must NOT be hijacked by waist heuristics even without category
    const euSiblings = ['36', '37', '38', '39', '40']
    expect(
      euSiblings.map(s => parseSize(s, { siblingLabels: euSiblings }))
    ).toEqual([
      { family: 'shoe_us', canonicalSizes: ['6'] },
      { family: 'shoe_us', canonicalSizes: ['7'] },
      { family: 'shoe_us', canonicalSizes: ['8'] },
      { family: 'shoe_us', canonicalSizes: ['9'] },
      { family: 'shoe_us', canonicalSizes: ['10'] }
    ])

    // Explicit waist syntax still parses as waist
    expect(parseSize('W36', { siblingLabels: euSiblings })).toEqual({
      family: 'waist',
      canonicalSizes: ['36']
    })
  })

  it('keeps kids sizes isolated', () => {
    expect(parseSize('4T')).toEqual({ family: 'kids', canonicalSizes: ['4T'] })
    expect(parseSize('6Y')).toEqual({ family: 'kids', canonicalSizes: ['6Y'] })
  })

  it('detects whether arbitrary option values are sizes', () => {
    expect(looksLikeSizeValues(['XS', 'S', 'M', 'L'])).toBe(true)
    expect(looksLikeSizeValues(['Black', 'Pink', 'Red'])).toBe(false)
    expect(looksLikeSizeValues(['Signed Poster', 'Vinyl LP'])).toBe(false)
  })
})

describe('bidirectional equivalence table & ordering', () => {
  it('expands XS <-> dress 0/2 <-> waist 24/25', () => {
    expect(APPAREL_EQUIV.length).toBeGreaterThan(5)

    const fromXs = expandEquivalentSizes([sizeKey('alpha', 'XS')])
    expect(fromXs.has(sizeKey('alpha', 'XS'))).toBe(true)
    expect(fromXs.has(sizeKey('dress_us', '0'))).toBe(true)
    expect(fromXs.has(sizeKey('dress_us', '2'))).toBe(true)
    expect(fromXs.has(sizeKey('waist', '24'))).toBe(true)
    expect(fromXs.has(sizeKey('waist', '25'))).toBe(true)

    const fromWaist = expandEquivalentSizes([sizeKey('waist', '26')])
    expect(fromWaist.has(sizeKey('alpha', 'S'))).toBe(true)
    expect(fromWaist.has(sizeKey('dress_us', '2'))).toBe(true)
    expect(fromWaist.has(sizeKey('dress_us', '4'))).toBe(true)
  })

  it('orders canonical sizes properly', () => {
    const unsorted = ['XL', 'XS', 'M', 'XXS', 'S', 'L']
    expect([...unsorted].sort((a, b) => compareCanonicalSizes('alpha', a, b))).toEqual([
      'XXS',
      'XS',
      'S',
      'M',
      'L',
      'XL'
    ])
  })
})
