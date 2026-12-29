import { describe, expect, it } from 'vitest'
import {
  CANONICAL_CATEGORIES,
  CANONICAL_COLORS,
  computeProductPriceCents,
  extractColorFromMetadata,
  isJunkProduct,
  normalizeCategory,
  normalizeColorText
} from './taxonomy'

describe('taxonomy normalization', () => {
  it('exposes exactly 11 canonical categories and 14 canonical colors', () => {
    expect(CANONICAL_CATEGORIES).toHaveLength(11)
    expect(CANONICAL_COLORS).toHaveLength(14)
  })

  it('filters out non-merchandise junk SKUs and $0 unavailable stubs', () => {
    expect(
      isJunkProduct(
        {
          title: 'Route Package Protection',
          handle: 'route-package-protection',
          product_type: 'Insurance'
        },
        195,
        true
      )
    ).toBe(true)

    expect(
      isJunkProduct(
        {
          title: 'Shipping Protection',
          handle: 'shipping_protection',
          product_type: ''
        },
        299,
        true
      )
    ).toBe(true)

    expect(
      isJunkProduct(
        {
          title: 'Draft Placeholder Tee',
          handle: 'draft-tee',
          product_type: 'Tops'
        },
        0,
        false
      )
    ).toBe(true)

    expect(
      isJunkProduct(
        {
          title: 'Silk Lace Slip Dress',
          handle: 'silk-lace-slip-dress',
          product_type: 'Dresses'
        },
        28500,
        true
      )
    ).toBe(false)

    // Real products tagged with gift-wrap or route-protection must never be dropped
    expect(
      isJunkProduct(
        {
          title: 'Satin Cami Top',
          handle: 'satin-cami-top',
          product_type: 'Tops',
          tags: ['gift-wrap', 'route-protection']
        } as Parameters<typeof isJunkProduct>[0],
        9800,
        true
      )
    ).toBe(false)
  })

  it('ignores vendor dump types and infers canonical category from title/tags', () => {
    expect(normalizeCategory('Rose Silk Mini Dress', 'WOMENS APPAREL')).toBe(
      'Dresses'
    )
    expect(normalizeCategory('Oversized Moto Jacket', 'MENS N/A')).toBe(
      'Outerwear'
    )
    expect(normalizeCategory('Cashmere Ribbed Cardigan', 'Bundle')).toBe(
      'Knitwear'
    )
    expect(normalizeCategory('Lace Balconette Bra', 'surprise')).toBe(
      'Intimates'
    )
    expect(normalizeCategory('Mini Shoulder Bag', '')).toBe('Bags')
    expect(normalizeCategory('Platform Mary Janes', '')).toBe('Shoes')
    expect(normalizeCategory('Ribbed Baby Tee', '')).toBe('Tops')
  })

  it('extracts canonical 14 color families from options, titles, and structured tags', () => {
    expect(normalizeColorText('Blush Rose')).toBe('Pink')
    expect(normalizeColorText('Optic White')).toBe('White / Ivory')
    expect(normalizeColorText('Caviar Noir')).toBe('Black')
    expect(normalizeColorText('Floral Jacquard')).toBe('Multi / Print')
    expect(normalizeColorText('Champagne Gold')).toBe('Metallic')

    expect(
      extractColorFromMetadata('BABY TEE IN PINK', [])
    ).toBe('Pink')
    expect(
      extractColorFromMetadata('Lace Bodysuit', ['clr-dscrp::bordeaux', 'new'])
    ).toBe('Red')
    expect(
      extractColorFromMetadata('Silk Slip', ['[color:ivory]'])
    ).toBe('White / Ivory')
  })

  it('computes priceCents from min available variant price (>0), fallback min variant', () => {
    expect(
      computeProductPriceCents([
        { priceCents: 4000, available: false },
        { priceCents: 6500, available: true },
        { priceCents: 8000, available: true }
      ])
    ).toBe(6500)

    expect(
      computeProductPriceCents([
        { priceCents: 0, available: true },
        { priceCents: 5200, available: false },
        { priceCents: 7000, available: false }
      ])
    ).toBe(5200)
  })
})
