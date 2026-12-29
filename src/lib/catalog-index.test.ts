import { describe, expect, it } from 'vitest'
import type { CompactProduct, StoreCatalog } from './catalog-types'
import {
  buildCatalogIndex,
  parseSmartQuery,
  queryCatalogIndex
} from './catalog-index'
import { sizeKey } from '~/server/normalize/sizes'

const makeCatalog = (): StoreCatalog[] => [
  {
    store: {
      id: 'fleurdumal',
      name: 'Fleur du Mal',
      kind: 'shopify',
      origin: 'https://fleurdumal.myshopify.com'
    },
    fetchedAt: 1_700_000_000_000,
    etag: '"test-1"',
    items: [
      {
        id: '1',
        storeId: 'fleurdumal',
        handle: 'pink-slip',
        url: 'https://fleurdumal.myshopify.com/products/pink-slip',
        title: 'Rose Silk Mini Dress',
        category: 'Dresses',
        colorFamily: 'Pink',
        priceCents: 8900,
        compareAtCents: null,
        currency: 'USD',
        available: true,
        arrivedSec: 1700000100,
        revisedSec: 1700000100,
        images: ['https://cdn.shopify.com/1.jpg'],
        sizesKnown: true,
        variants: [
          {
            id: '101',
            label: 'XS',
            canonicalSizes: ['XS'],
            sizeFamily: 'alpha',
            colorRaw: 'Pink',
            colorFamily: 'Pink',
            priceCents: 8900,
            available: true,
            cartUrl: 'https://fleurdumal.myshopify.com/cart/101:1'
          },
          {
            id: '102',
            label: 'S',
            canonicalSizes: ['S'],
            sizeFamily: 'alpha',
            colorRaw: 'Black',
            colorFamily: 'Black',
            priceCents: 8900,
            available: false,
            cartUrl: 'https://fleurdumal.myshopify.com/cart/102:1'
          }
        ],
        searchHay: 'rose silk mini dress fleur du mal dresses pink black'
      },
      {
        id: '2',
        storeId: 'fleurdumal',
        handle: 'black-corset',
        url: 'https://fleurdumal.myshopify.com/products/black-corset',
        title: 'Lace Corset Top',
        category: 'Tops',
        colorFamily: 'Black',
        priceCents: 14500,
        compareAtCents: null,
        currency: 'USD',
        available: true,
        arrivedSec: 1700000200,
        revisedSec: 1700000500,
        images: ['https://cdn.shopify.com/2.jpg'],
        sizesKnown: true,
        variants: [
          {
            id: '201',
            label: '2',
            canonicalSizes: ['2'],
            sizeFamily: 'dress_us',
            colorRaw: 'Black',
            colorFamily: 'Black',
            priceCents: 14500,
            available: true,
            cartUrl: 'https://fleurdumal.myshopify.com/cart/201:1'
          }
        ],
        searchHay: 'lace corset top fleur du mal tops black'
      }
    ]
  },
  {
    store: {
      id: 'o-mighty.com/products/NEW_PRODUCT',
      name: 'O-Mighty · New',
      kind: 'omighty',
      origin: 'https://o-mighty.com'
    },
    fetchedAt: 1_700_000_000_000,
    etag: '"test-2"',
    items: [
      {
        id: '999',
        storeId: 'o-mighty.com/products/NEW_PRODUCT',
        handle: '999',
        url: 'https://o-mighty.com/products/NEW_PRODUCT/all/999',
        title: 'BABY TEE IN PINK',
        category: 'Tops',
        colorFamily: 'Pink',
        priceCents: 4200,
        compareAtCents: null,
        currency: 'USD',
        available: true,
        arrivedSec: 1700000300,
        revisedSec: 1700000300,
        images: ['https://o-mighty.com/img.png'],
        sizesKnown: false,
        variants: [
          {
            id: '999-default',
            label: 'Default',
            canonicalSizes: [],
            sizeFamily: null,
            colorRaw: null,
            colorFamily: 'Pink',
            priceCents: 4200,
            available: true,
            cartUrl: 'https://o-mighty.com/products/NEW_PRODUCT/all/999'
          }
        ],
        searchHay: 'baby tee in pink o-mighty tops pink'
      }
    ]
  }
]

describe('parseSmartQuery', () => {
  it('parses natural-language price, size, color, category, and stock intents', () => {
    const q = parseSmartQuery('pink dress xs under 100 in stock')
    expect(q.colors).toEqual(['Pink'])
    expect(q.categories).toEqual(['Dresses'])
    expect(q.sizeKeys).toEqual([sizeKey('alpha', 'XS')])
    expect(q.maxPriceCents).toBe(10000)
    expect(q.inStockOnly).toBe(true)
    expect(q.tokens).toEqual([])
  })

  it('keeps free-text tokens alongside extracted intents', () => {
    const q = parseSmartQuery('black corset $50-$200')
    expect(q.colors).toEqual(['Black'])
    expect(q.minPriceCents).toBe(5000)
    expect(q.maxPriceCents).toBe(20000)
    expect(q.tokens).toEqual(['corset'])
  })

  it('does not hijack fabric/motif words as colors or size ranges as prices', () => {
    const fabric = parseSmartQuery('floral denim ballet linen sequin pearl')
    expect(fabric.colors).toEqual([])
    expect(fabric.tokens).toEqual([
      'floral',
      'denim',
      'ballet',
      'linen',
      'sequin',
      'pearl'
    ])

    const sizeRange = parseSmartQuery('size 8-10 dress')
    expect(sizeRange.minPriceCents).toBeNull()
    expect(sizeRange.maxPriceCents).toBeNull()
    expect(sizeRange.sizeKeys).toEqual([
      sizeKey('dress_us', '8'),
      sizeKey('dress_us', '10')
    ])

    const waistRange = parseSmartQuery('jeans 26-28')
    expect(waistRange.minPriceCents).toBeNull()
    expect(waistRange.maxPriceCents).toBeNull()
    expect(waistRange.tokens).toEqual(['jeans', '26-28'])
  })
})

describe('catalog index & variant-coupled filtering', () => {
  it('evaluates size + color + availability coupled per variant', () => {
    const idx = buildCatalogIndex(makeCatalog())

    // Item 1 has Pink/XS (available) and Black/S (sold out).
    // Filtering for Black + XS should NOT match item 1!
    const mismatch = queryCatalogIndex(idx, {
      sort: 'newest',
      search: '',
      facets: {
        color: ['Black'],
        size: [sizeKey('alpha', 'XS')]
      },
      mySizesActive: false,
      mySizeKeys: [],
      includeEquivalents: false,
      includeUnknownSizes: false
    })
    expect(mismatch.totalCount).toBe(0)

    // With includeEquivalents: true, XS expands to dress 2 -> matches Black Corset (size 2)!
    const withEquiv = queryCatalogIndex(idx, {
      sort: 'newest',
      search: '',
      facets: {
        color: ['Black'],
        size: [sizeKey('alpha', 'XS')]
      },
      mySizesActive: false,
      mySizeKeys: [],
      includeEquivalents: true,
      includeUnknownSizes: false
    })
    expect(withEquiv.totalCount).toBe(1)
    expect(idx.items[withEquiv.indices[0]].product.id).toBe('2')

    // Filtering for Pink + XS with includeUnknownSizes: true includes O-Mighty Pink tee!
    const withUnknown = queryCatalogIndex(idx, {
      sort: 'newest',
      search: '',
      facets: {
        color: ['Pink'],
        size: [sizeKey('alpha', 'XS')]
      },
      mySizesActive: false,
      mySizeKeys: [],
      includeEquivalents: false,
      includeUnknownSizes: true
    })
    expect(withUnknown.totalCount).toBe(2)
  })

  it('supports natural-language query directly against the index', () => {
    const idx = buildCatalogIndex(makeCatalog())
    const res = queryCatalogIndex(idx, {
      sort: 'newest',
      search: 'pink dress xs under 100',
      facets: {},
      mySizesActive: false,
      mySizeKeys: [],
      includeEquivalents: false,
      includeUnknownSizes: false
    })
    expect(res.totalCount).toBe(1)
    expect(idx.items[res.indices[0]].product.handle).toBe('pink-slip')
  })

  it('indexes and queries 5,000 products quickly', () => {
    const bigItems: CompactProduct[] = Array.from({ length: 5000 }, (_, i) => ({
      id: String(i),
      storeId: 'bigstore',
      handle: `item-${i}`,
      url: `https://bigstore.myshopify.com/products/item-${i}`,
      title: `Item ${i} ${i % 2 === 0 ? 'Silk Dress' : 'Baby Tee'}`,
      category: i % 2 === 0 ? 'Dresses' : 'Tops',
      colorFamily: i % 3 === 0 ? 'Pink' : 'Black',
      priceCents: 3000 + (i % 200) * 100,
      compareAtCents: null,
      currency: 'USD',
      available: i % 5 !== 0,
      arrivedSec: 1700000000 + i,
      revisedSec: 1700000000 + i,
      images: ['https://cdn.shopify.com/x.jpg'],
      sizesKnown: true,
      variants: [
        {
          id: `${i}1`,
          label: 'XS',
          canonicalSizes: ['XS'],
          sizeFamily: 'alpha',
          colorRaw: 'Pink',
          colorFamily: i % 3 === 0 ? 'Pink' : 'Black',
          priceCents: 3000 + (i % 200) * 100,
          available: i % 5 !== 0,
          cartUrl: `https://bigstore.myshopify.com/cart/${i}1:1`
        }
      ],
      searchHay: `item ${i} silk dress baby tee pink black`
    }))

    const t0 = performance.now()
    const index = buildCatalogIndex([
      {
        store: {
          id: 'bigstore',
          name: 'Big Store',
          kind: 'shopify',
          origin: 'https://bigstore.myshopify.com'
        },
        fetchedAt: Date.now(),
        etag: '"big"',
        items: bigItems
      }
    ])
    const buildMs = performance.now() - t0

    const t1 = performance.now()
    const res = queryCatalogIndex(index, {
      sort: 'price_asc',
      search: 'pink dress xs under 100',
      facets: { availability: ['in_stock'] },
      mySizesActive: false,
      mySizeKeys: [],
      includeEquivalents: true,
      includeUnknownSizes: true
    })
    const queryMs = performance.now() - t1

    expect(res.totalCount).toBeGreaterThan(0)
    expect(buildMs).toBeLessThan(60)
    expect(queryMs).toBeLessThan(30)
  })

  it('does not let an unrecognized variant color inherit product.colorFamily', () => {
    const idx = buildCatalogIndex([
      {
        store: {
          id: 'test',
          name: 'Test',
          kind: 'shopify',
          origin: 'https://test.myshopify.com'
        },
        fetchedAt: 1_700_000_000_000,
        etag: '"u"',
        items: [
          {
            id: '10',
            storeId: 'test',
            handle: 'tee',
            url: 'https://test.myshopify.com/products/tee',
            title: 'Tee',
            category: 'Tops',
            colorFamily: 'Pink',
            priceCents: 4000,
            compareAtCents: null,
            currency: 'USD',
            available: true,
            arrivedSec: 1700000000,
            revisedSec: 1700000000,
            images: [],
            sizesKnown: true,
            variants: [
              {
                id: '1',
                label: 'XS',
                canonicalSizes: ['XS'],
                sizeFamily: 'alpha',
                colorRaw: 'Pink',
                colorFamily: 'Pink',
                priceCents: 4000,
                available: false
              },
              {
                id: '2',
                label: 'S',
                canonicalSizes: ['S'],
                sizeFamily: 'alpha',
                colorRaw: 'Unusual Dye',
                colorFamily: null,
                priceCents: 4000,
                available: true
              }
            ],
            searchHay: 'tee tops pink unusual dye'
          }
        ]
      }
    ])

    // Pink is sold out and S has unrecognized color (null), so In Stock + Pink must NOT match
    const res = queryCatalogIndex(idx, {
      sort: 'newest',
      search: '',
      facets: { color: ['Pink'], availability: ['in_stock'] },
      mySizesActive: false,
      mySizeKeys: [],
      includeEquivalents: false,
      includeUnknownSizes: false
    })
    expect(res.totalCount).toBe(0)
  })
})
