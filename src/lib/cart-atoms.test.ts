import { createStore } from 'jotai'
import { describe, expect, it } from 'vitest'
import {
  addToCartAtom,
  buildShopifyCheckoutUrl,
  buildWooCommerceItemUrl,
  cartCountAtom,
  cartGrandTotalAtom,
  cartGroupsAtom,
  cartItemsAtom,
  changeCartSizeAtom,
  clearCartAllAtom,
  clearCartStoreAtom,
  formatShoppingListText,
  groupCartItems,
  setCartQtyAtom,
  type CartItem
} from './cart-atoms'

describe('cart URL builders & grouping', () => {
  it('builds Shopify checkout and storefront cart permalinks', () => {
    expect(
      buildShopifyCheckoutUrl('https://fleurdumal.myshopify.com', [
        { variantId: '41234567890', qty: 1 },
        { variantId: '49876543210', qty: 2 }
      ])
    ).toBe('https://fleurdumal.myshopify.com/cart/41234567890:1,49876543210:2')

    expect(
      buildShopifyCheckoutUrl(
        'https://fleurdumal.myshopify.com/',
        [{ variantId: '41234567890', qty: 1 }],
        { storefrontPage: true }
      )
    ).toBe('https://fleurdumal.myshopify.com/cart/41234567890:1?storefront=true')

    expect(
      buildShopifyCheckoutUrl('https://fleurdumal.myshopify.com', [
        { variantId: 'non-numeric', qty: 1 }
      ])
    ).toBeNull()
  })

  it('builds WooCommerce per-item add-to-cart URLs for variable and simple products', () => {
    expect(
      buildWooCommerceItemUrl(
        'https://shop.example.com',
        '8841',
        2,
        'https://shop.example.com/product/dress'
      )
    ).toBe('https://shop.example.com/cart/?add-to-cart=8841&quantity=2')

    expect(
      buildWooCommerceItemUrl(
        'https://shop.example.com',
        '226207-default',
        1,
        'https://shop.example.com/product/cuffs'
      )
    ).toBe('https://shop.example.com/cart/?add-to-cart=226207&quantity=1')
  })

  it('groups items by store and formats shopping lists', () => {
    const items: CartItem[] = [
      {
        key: 'fleurdumal::1::1001',
        storeId: 'fleurdumal',
        storeName: 'Fleur du Mal',
        storeKind: 'shopify',
        storeOrigin: 'https://fleurdumal.myshopify.com',
        productId: '1',
        handle: 'slip',
        title: 'Silk Slip Dress',
        url: 'https://fleurdumal.myshopify.com/products/slip',
        image: '',
        variantId: '1001',
        sizeLabel: 'XS',
        priceCents: 24500,
        currency: 'USD',
        qty: 1,
        cartUrl: 'https://fleurdumal.myshopify.com/cart/1001:1',
        addedAt: 1
      },
      {
        key: 'o-mighty.com/products/NEW_PRODUCT::99::9901',
        storeId: 'o-mighty.com/products/NEW_PRODUCT',
        storeName: 'O-Mighty · New',
        storeKind: 'omighty',
        storeOrigin: 'https://o-mighty.com',
        productId: '99',
        handle: '99',
        title: 'Baby Tee',
        url: 'https://o-mighty.com/products/NEW_PRODUCT/all/99',
        image: '',
        variantId: '9901',
        sizeLabel: 'S',
        priceCents: 4800,
        currency: 'USD',
        qty: 2,
        cartUrl: 'https://o-mighty.com/products/NEW_PRODUCT/all/99',
        addedAt: 2
      }
    ]

    const groups = groupCartItems(items)
    expect(groups).toHaveLength(2)
    expect(groups[0].shopifyCheckoutUrl).toBe(
      'https://fleurdumal.myshopify.com/cart/1001:1'
    )
    expect(groups[1].shopifyCheckoutUrl).toBeNull()
    expect(groups[1].subtotalCents).toBe(9600)

    const text = formatShoppingListText(groups[1])
    expect(text).toContain('O-Mighty · New (2 items)')
    expect(text).toContain('Baby Tee — Size S ×2 ($48.00)')
  })
})

describe('cart Jotai actions', () => {
  it('adds, increments, switches size (merging duplicates), and clears', () => {
    const store = createStore()
    store.set(cartItemsAtom, [])

    const base = {
      storeId: 'galaxies13x',
      storeName: 'Praying',
      storeKind: 'shopify' as const,
      storeOrigin: 'https://galaxies13x.myshopify.com',
      productId: '50',
      handle: 'hoodie',
      title: 'Praying Hoodie',
      url: 'https://galaxies13x.myshopify.com/products/hoodie',
      image: '',
      currency: 'USD',
      priceCents: 12000
    }

    store.set(addToCartAtom, {
      ...base,
      variantId: '5001',
      sizeLabel: 'XS',
      cartUrl: 'https://galaxies13x.myshopify.com/cart/5001:1'
    })
    store.set(addToCartAtom, {
      ...base,
      variantId: '5001',
      sizeLabel: 'XS',
      cartUrl: 'https://galaxies13x.myshopify.com/cart/5001:1'
    })
    store.set(addToCartAtom, {
      ...base,
      variantId: '5002',
      sizeLabel: 'S',
      cartUrl: 'https://galaxies13x.myshopify.com/cart/5002:1'
    })

    expect(store.get(cartCountAtom)).toBe(3)
    expect(store.get(cartGrandTotalAtom)).toBe(36000)
    expect(store.get(cartGroupsAtom)[0].shopifyCheckoutUrl).toBe(
      'https://galaxies13x.myshopify.com/cart/5001:2,5002:1'
    )

    // Switch XS -> S merges quantities into S (qty 3)
    store.set(changeCartSizeAtom, {
      key: 'galaxies13x::50::5001',
      nextVariant: {
        id: '5002',
        label: 'S',
        priceCents: 12000,
        available: true,
        cartUrl: 'https://galaxies13x.myshopify.com/cart/5002:1'
      }
    })
    expect(store.get(cartItemsAtom)).toHaveLength(1)
    expect(store.get(cartItemsAtom)[0].qty).toBe(3)

    store.set(setCartQtyAtom, { key: 'galaxies13x::50::5002', qty: 1 })
    expect(store.get(cartCountAtom)).toBe(1)

    store.set(clearCartStoreAtom, 'galaxies13x')
    expect(store.get(cartCountAtom)).toBe(0)

    store.set(addToCartAtom, {
      ...base,
      variantId: '5002',
      sizeLabel: 'S',
      cartUrl: 'https://galaxies13x.myshopify.com/cart/5002:1'
    })
    store.set(clearCartAllAtom)
    expect(store.get(cartItemsAtom)).toEqual([])
  })
})
