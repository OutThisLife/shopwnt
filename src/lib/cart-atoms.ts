import { atom } from 'jotai'
import { atomWithStorage } from 'jotai/utils'
import type { StoreKind } from './catalog-types'

export interface CartVariantOption {
  id: string
  label: string
  priceCents: number
  available: boolean
  cartUrl: string
}

export interface CartItem {
  key: string
  storeId: string
  storeName: string
  storeKind: StoreKind
  storeOrigin: string
  productId: string
  handle: string
  title: string
  url: string
  image: string
  variantId: string
  sizeLabel: string
  priceCents: number
  currency: string
  qty: number
  cartUrl: string
  availableVariants?: CartVariantOption[]
  addedAt: number
}

export interface CartStoreGroup {
  storeId: string
  storeName: string
  storeKind: StoreKind
  storeOrigin: string
  items: CartItem[]
  itemCount: number
  subtotalCents: number
  currency: string
  shopifyCheckoutUrl: string | null
  shopifyCartPageUrl: string | null
}

export const makeCartKey = (
  storeId: string,
  productId: string,
  variantId: string
): string => `${storeId}::${productId}::${variantId}`

/** Build a Shopify multi-item checkout or cart permalink (`https://<origin>/cart/<vid1>:<qty1>,<vid2>:<qty2>`). */
export const buildShopifyCheckoutUrl = (
  origin: string,
  items: Pick<CartItem, 'variantId' | 'qty'>[],
  options: { storefrontPage?: boolean } = {}
): string | null => {
  const cleanOrigin = origin.replace(/\/+$/, '')
  const pairs = items
    .filter(i => /^\d+$/.test(String(i.variantId)) && i.qty > 0)
    .map(i => `${i.variantId}:${i.qty}`)

  if (!pairs.length) return null

  const base = `${cleanOrigin}/cart/${pairs.join(',')}`
  return options.storefrontPage ? `${base}?storefront=true` : base
}

/** Build a WooCommerce per-item add-to-cart URL (`https://<origin>/cart/?add-to-cart=<id>&quantity=<qty>`). */
export const buildWooCommerceItemUrl = (
  origin: string,
  variantId: string,
  qty: number,
  fallbackUrl: string
): string => {
  const match = /^(\d+)(?:-default)?$/.exec(variantId.trim())
  if (!match) return fallbackUrl
  const cleanOrigin = origin.replace(/\/+$/, '')
  return `${cleanOrigin}/cart/?add-to-cart=${match[1]}&quantity=${Math.max(1, qty)}`
}

/** Format a human-readable copyable shopping list for any store group. */
export const formatShoppingListText = (group: CartStoreGroup): string => {
  const lines = [`${group.storeName} (${group.itemCount} items)`]
  for (const item of group.items) {
    const price = (item.priceCents / 100).toLocaleString('en-US', {
      style: 'currency',
      currency: item.currency || 'USD'
    })
    const sizePart =
      item.sizeLabel && item.sizeLabel !== 'Default'
        ? ` — Size ${item.sizeLabel}`
        : ''
    const qtyPart = item.qty > 1 ? ` ×${item.qty}` : ''
    lines.push(`• ${item.title}${sizePart}${qtyPart} (${price})\n  ${item.url}`)
  }
  return lines.join('\n')
}

export const groupCartItems = (items: CartItem[]): CartStoreGroup[] => {
  const byStore = new Map<string, CartItem[]>()
  for (const item of items) {
    const list = byStore.get(item.storeId) ?? []
    list.push(item)
    byStore.set(item.storeId, list)
  }

  const groups: CartStoreGroup[] = []
  for (const [storeId, list] of byStore) {
    const first = list[0]
    const subtotalCents = list.reduce((sum, i) => sum + i.priceCents * i.qty, 0)
    const itemCount = list.reduce((sum, i) => sum + i.qty, 0)
    const isShopify = first.storeKind === 'shopify'

    groups.push({
      storeId,
      storeName: first.storeName,
      storeKind: first.storeKind,
      storeOrigin: first.storeOrigin,
      items: list,
      itemCount,
      subtotalCents,
      currency: first.currency || 'USD',
      shopifyCheckoutUrl: isShopify
        ? buildShopifyCheckoutUrl(first.storeOrigin, list)
        : null,
      shopifyCartPageUrl: isShopify
        ? buildShopifyCheckoutUrl(first.storeOrigin, list, {
            storefrontPage: true
          })
        : null
    })
  }

  return groups
}

export const cartItemsAtom = atomWithStorage<CartItem[]>('shopwnt:cart:v1', [])

export type DockPane = 'bag' | 'saved' | 'inspect'

/** The pane outlives closing, so reopening lands where she left off. */
export const dockAtom = atom<{ open: boolean; pane: DockPane }>({
  open: false,
  pane: 'bag'
})

/** Opens a pane, or closes the dock when that pane is already showing. */
export const toggleDockAtom = atom(null, (get, set, pane: DockPane) => {
  const dock = get(dockAtom)
  set(dockAtom, { pane, open: !(dock.open && dock.pane === pane) })
})

export const cartCountAtom = atom(get =>
  get(cartItemsAtom).reduce((n, item) => n + item.qty, 0)
)

export const cartGrandTotalAtom = atom(get =>
  get(cartItemsAtom).reduce((sum, item) => sum + item.priceCents * item.qty, 0)
)

export const cartGroupsAtom = atom(get => groupCartItems(get(cartItemsAtom)))

/** Quick lookup set of `${storeId}::${productId}::${variantId}` -> qty for card pill state. */
export const cartQtyByKeyAtom = atom(get => {
  const map = new Map<string, number>()
  for (const item of get(cartItemsAtom)) {
    map.set(item.key, item.qty)
  }
  return map
})

export type AddToCartInput = Omit<CartItem, 'key' | 'qty' | 'addedAt'> & {
  qty?: number
}

export const addToCartAtom = atom(
  null,
  (get, set, input: AddToCartInput) => {
    const key = makeCartKey(input.storeId, input.productId, input.variantId)
    const addQty = Math.max(1, input.qty ?? 1)
    const current = get(cartItemsAtom)
    const idx = current.findIndex(i => i.key === key)

    if (idx >= 0) {
      const next = [...current]
      next[idx] = {
        ...next[idx],
        qty: next[idx].qty + addQty,
        priceCents: input.priceCents,
        availableVariants: input.availableVariants ?? next[idx].availableVariants
      }
      set(cartItemsAtom, next)
    } else {
      set(cartItemsAtom, [
        ...current,
        {
          ...input,
          key,
          qty: addQty,
          addedAt: Date.now()
        }
      ])
    }
  }
)

export const setCartQtyAtom = atom(
  null,
  (get, set, { key, qty }: { key: string; qty: number }) => {
    const current = get(cartItemsAtom)
    if (qty <= 0) {
      set(
        cartItemsAtom,
        current.filter(i => i.key !== key)
      )
      return
    }
    set(
      cartItemsAtom,
      current.map(i => (i.key === key ? { ...i, qty } : i))
    )
  }
)

export const changeCartSizeAtom = atom(
  null,
  (
    get,
    set,
    {
      key,
      nextVariant
    }: {
      key: string
      nextVariant: CartVariantOption
    }
  ) => {
    const current = get(cartItemsAtom)
    const existing = current.find(i => i.key === key)
    if (!existing) return

    const newKey = makeCartKey(
      existing.storeId,
      existing.productId,
      nextVariant.id
    )
    if (newKey === key) return

    const mergeTarget = current.find(i => i.key === newKey)
    if (mergeTarget) {
      set(
        cartItemsAtom,
        current
          .filter(i => i.key !== key)
          .map(i =>
            i.key === newKey
              ? {
                  ...i,
                  qty: i.qty + existing.qty,
                  priceCents: nextVariant.priceCents,
                  cartUrl: nextVariant.cartUrl
                }
              : i
          )
      )
      return
    }

    set(
      cartItemsAtom,
      current.map(i =>
        i.key === key
          ? {
              ...i,
              key: newKey,
              variantId: nextVariant.id,
              sizeLabel: nextVariant.label,
              priceCents: nextVariant.priceCents,
              cartUrl: nextVariant.cartUrl
            }
          : i
      )
    )
  }
)

/** Removes items at once and returns the undo, which keeps anything added since. */
export const removeCartItemsAtom = atom(null, (get, set, keys: string[]) => {
  const before = get(cartItemsAtom)
  set(
    cartItemsAtom,
    before.filter(i => !keys.includes(i.key))
  )

  return () => {
    const now = get(cartItemsAtom)
    const restored = before.filter(
      i => keys.includes(i.key) && !now.some(n => n.key === i.key)
    )
    set(
      cartItemsAtom,
      [...now, ...restored].sort((a, b) => a.addedAt - b.addedAt)
    )
  }
})
