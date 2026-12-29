'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import {
  Check,
  Copy,
  ExternalLink,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  TriangleAlert
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  buildShopifyCheckoutUrl,
  buildWooCommerceItemUrl,
  cartCountAtom,
  cartGrandTotalAtom,
  cartGroupsAtom,
  cartItemsAtom,
  cartOpenAtom,
  changeCartSizeAtom,
  clearCartAllAtom,
  clearCartStoreAtom,
  formatMoney,
  formatShoppingListText,
  removeCartItemAtom,
  setCartQtyAtom,
  type CartItem,
  type CartStoreGroup,
  type StoreCatalog
} from '~/lib'
import { cn } from '~/lib/utils'
import type { InspectResult } from '~/pages/api/inspect'
import { Button } from './ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle
} from './ui/sheet'

interface LiveItemStatus {
  available: boolean
  livePriceCents: number | null
}

function CartItemRow({
  item,
  liveStatus
}: {
  item: CartItem
  liveStatus?: LiveItemStatus
}) {
  const setQty = useSetAtom(setCartQtyAtom)
  const changeSize = useSetAtom(changeCartSizeAtom)
  const remove = useSetAtom(removeCartItemAtom)

  const soldOut = liveStatus ? !liveStatus.available : false
  const effectivePriceCents = liveStatus?.livePriceCents ?? item.priceCents
  const priceChanged =
    liveStatus?.livePriceCents !== null &&
    liveStatus?.livePriceCents !== undefined &&
    liveStatus.livePriceCents !== item.priceCents

  const switchableVariants = item.availableVariants?.filter(
    v => v.label && v.label !== 'Default'
  )

  return (
    <li
      className={cn(
        'flex gap-3 py-3',
        soldOut && 'opacity-70'
      )}>
      <a
        className="bg-muted/50 relative aspect-3/4 w-16 shrink-0 overflow-hidden rounded-md border"
        href={item.url}
        rel="noopener noreferrer"
        target="_blank">
        {item.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={item.title}
            className="size-full object-contain object-center"
            decoding="async"
            loading="lazy"
            src={item.image}
          />
        ) : null}
      </a>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <a
              className="hover:text-primary line-clamp-2 text-sm leading-snug font-medium hover:underline"
              href={item.url}
              rel="noopener noreferrer"
              target="_blank">
              {item.title}
            </a>

            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {switchableVariants && switchableVariants.length > 1 ? (
                <select
                  aria-label={`Change size for ${item.title}`}
                  className="border-border bg-background h-6 rounded-md border px-1.5 text-xs font-medium"
                  onChange={e => {
                    const next = switchableVariants.find(
                      v => v.id === e.target.value
                    )
                    if (next) {
                      changeSize({ key: item.key, nextVariant: next })
                    }
                  }}
                  value={item.variantId}>
                  {switchableVariants.map(v => (
                    <option
                      disabled={!v.available && v.id !== item.variantId}
                      key={v.id}
                      value={v.id}>
                      {v.label}
                      {!v.available ? ' (sold out)' : ''}
                    </option>
                  ))}
                </select>
              ) : item.sizeLabel && item.sizeLabel !== 'Default' ? (
                <span className="text-muted-foreground text-xs">
                  Size {item.sizeLabel}
                </span>
              ) : null}

              {soldOut && (
                <span className="text-destructive inline-flex items-center gap-1 text-xs font-medium">
                  <TriangleAlert className="size-3" />
                  Sold out
                </span>
              )}

              {priceChanged && liveStatus?.livePriceCents !== null && (
                <span className="text-primary text-xs font-medium">
                  Now {formatMoney(liveStatus.livePriceCents, item.currency)}
                </span>
              )}
            </div>
          </div>

          <button
            aria-label={`Remove ${item.title}`}
            className="text-muted-foreground hover:text-destructive shrink-0 rounded-md p-1 transition-colors"
            onClick={() => remove(item.key)}
            type="button">
            <Trash2 className="size-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              aria-label="Decrease quantity"
              className="border-border hover:bg-accent grid size-6 place-items-center rounded-md border transition-colors"
              onClick={() => setQty({ key: item.key, qty: item.qty - 1 })}
              type="button">
              <Minus className="size-3" />
            </button>
            <span className="min-w-6 text-center text-xs font-medium tabular-nums">
              {item.qty}
            </span>
            <button
              aria-label="Increase quantity"
              className="border-border hover:bg-accent grid size-6 place-items-center rounded-md border transition-colors"
              onClick={() => setQty({ key: item.key, qty: item.qty + 1 })}
              type="button">
              <Plus className="size-3" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {item.storeKind === 'woocommerce' && !soldOut && (
              <a
                className="text-primary text-xs font-medium hover:underline"
                href={buildWooCommerceItemUrl(
                  item.storeOrigin,
                  item.variantId,
                  item.qty,
                  item.url
                )}
                rel="noopener noreferrer"
                target="_blank">
                Add on store
              </a>
            )}

            {item.storeKind !== 'shopify' &&
              item.storeKind !== 'woocommerce' && (
                <a
                  className="text-muted-foreground hover:text-primary inline-flex items-center gap-0.5 text-xs hover:underline"
                  href={item.url}
                  rel="noopener noreferrer"
                  target="_blank">
                  Open
                  {item.sizeLabel && item.sizeLabel !== 'Default'
                    ? ` (${item.sizeLabel})`
                    : ''}
                  <ExternalLink className="size-2.5" />
                </a>
              )}

            <span className="text-sm font-medium tabular-nums">
              {formatMoney(effectivePriceCents * item.qty, item.currency)}
            </span>
          </div>
        </div>
      </div>
    </li>
  )
}

function StoreGroupCard({
  group,
  statuses
}: {
  group: CartStoreGroup
  statuses: Record<string, LiveItemStatus>
}) {
  const clearStore = useSetAtom(clearCartStoreAtom)
  const [copied, setCopied] = useState(false)

  const buyableItems = group.items.filter(i => statuses[i.key]?.available !== false)
  const liveSubtotal = group.items.reduce(
    (sum, i) =>
      sum + (statuses[i.key]?.livePriceCents ?? i.priceCents) * i.qty,
    0
  )

  const shopifyCheckoutUrl =
    group.storeKind === 'shopify'
      ? buildShopifyCheckoutUrl(group.storeOrigin, buyableItems)
      : null
  const shopifyCartPageUrl =
    group.storeKind === 'shopify'
      ? buildShopifyCheckoutUrl(group.storeOrigin, buyableItems, {
          storefrontPage: true
        })
      : null

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast.success(label)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error('Could not copy to clipboard')
    }
  }

  const openAllItems = () => {
    const urls = [...new Set(buyableItems.map(i => i.url))]
    let blocked = 0

    for (const url of urls) {
      // Omit `noopener` from features so browsers return the Window handle and
      // `!win` accurately detects popup blocking; then null out opener manually.
      const win = window.open(url, '_blank')
      if (win) {
        try {
          win.opener = null
        } catch {
          // Cross-origin restriction
        }
      } else {
        blocked++
      }
    }

    if (blocked > 0) {
      toast.warning(
        `Browser blocked ${blocked} ${blocked === 1 ? 'tab' : 'tabs'}`,
        {
          description: 'Allow popups or copy the shopping list instead.',
          action: {
            label: 'Copy list',
            onClick: () =>
              void copyText(
                formatShoppingListText(group),
                'Shopping list copied'
              )
          }
        }
      )
    }
  }

  const storeCartHref =
    group.storeKind === 'shopify'
      ? shopifyCartPageUrl ?? `${group.storeOrigin.replace(/\/+$/, '')}/cart`
      : `${group.storeOrigin.replace(/\/+$/, '')}/cart`

  return (
    <section className="rounded-xl border p-3.5">
      <div className="flex items-center justify-between gap-2 pb-2">
        <div className="min-w-0">
          <a
            className="hover:text-primary inline-flex max-w-full items-center gap-1 text-sm font-semibold hover:underline"
            href={storeCartHref}
            rel="noopener noreferrer"
            target="_blank"
            title={`Open ${group.storeName} cart`}>
            <span className="truncate">{group.storeName}</span>
            <ExternalLink className="size-3 shrink-0 opacity-50" />
          </a>
          <p className="text-muted-foreground text-xs tabular-nums">
            {group.itemCount} {group.itemCount === 1 ? 'item' : 'items'} ·{' '}
            {formatMoney(liveSubtotal, group.currency)}
          </p>
        </div>

        <Button
          className="text-muted-foreground hover:text-destructive h-7 px-2 text-xs"
          onClick={() => clearStore(group.storeId)}
          size="sm"
          variant="ghost">
          Clear
        </Button>
      </div>

      <ul className="divide-border/70 divide-y border-t">
        {group.items.map(item => (
          <CartItemRow
            item={item}
            key={item.key}
            liveStatus={statuses[item.key]}
          />
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3">
        {group.storeKind === 'shopify' ? (
          shopifyCartPageUrl && shopifyCheckoutUrl ? (
            <>
              <Button asChild className="h-8 flex-1 text-xs" size="sm">
                <a
                  href={shopifyCartPageUrl}
                  rel="noopener noreferrer"
                  target="_blank">
                  Open {group.storeName} cart
                  <ExternalLink className="size-3" />
                </a>
              </Button>

              <Button
                asChild
                className="h-8 px-2.5 text-xs"
                size="sm"
                variant="outline">
                <a
                  href={shopifyCheckoutUrl}
                  rel="noopener noreferrer"
                  target="_blank">
                  Checkout
                </a>
              </Button>

              <Button
                aria-label={`Copy ${group.storeName} cart link`}
                className="size-8"
                onClick={() => copyText(shopifyCartPageUrl, 'Cart link copied')}
                size="icon"
                variant="outline">
                {copied ? (
                  <Check className="text-success size-3.5" />
                ) : (
                  <Copy className="size-3.5" />
                )}
              </Button>
            </>
          ) : (
            <Button className="h-8 flex-1 text-xs" disabled size="sm">
              All items sold out
            </Button>
          )
        ) : group.storeKind === 'woocommerce' ? (
          <>
            <Button asChild className="h-8 flex-1 text-xs" size="sm">
              <a
                href={storeCartHref}
                rel="noopener noreferrer"
                target="_blank">
                Open {group.storeName} cart
                <ExternalLink className="size-3" />
              </a>
            </Button>

            <Button
              className="h-8 px-2.5 text-xs"
              onClick={() =>
                copyText(formatShoppingListText(group), 'Shopping list copied')
              }
              size="sm"
              variant="outline">
              {copied ? (
                <Check className="text-success size-3.5" />
              ) : (
                <Copy className="size-3.5" />
              )}
              Copy list
            </Button>
          </>
        ) : (
          <>
            <Button
              className="h-8 flex-1 text-xs"
              disabled={!buyableItems.length}
              onClick={openAllItems}
              size="sm">
              Open {buyableItems.length}{' '}
              {buyableItems.length === 1 ? 'item' : 'items'}
              <ExternalLink className="size-3" />
            </Button>

            <Button
              asChild
              className="h-8 px-2.5 text-xs"
              size="sm"
              variant="outline">
              <a
                href={storeCartHref}
                rel="noopener noreferrer"
                target="_blank">
                Store cart
              </a>
            </Button>

            <Button
              aria-label="Copy shopping list"
              className="size-8"
              onClick={() =>
                copyText(formatShoppingListText(group), 'Shopping list copied')
              }
              size="icon"
              variant="outline">
              {copied ? (
                <Check className="text-success size-3.5" />
              ) : (
                <Copy className="size-3.5" />
              )}
            </Button>
          </>
        )}
      </div>
    </section>
  )
}

export function CartDrawer() {
  const [open, setOpen] = useAtom(cartOpenAtom)
  const items = useAtomValue(cartItemsAtom)
  const count = useAtomValue(cartCountAtom)
  const grandTotal = useAtomValue(cartGrandTotalAtom)
  const groups = useAtomValue(cartGroupsAtom)
  const clearAll = useSetAtom(clearCartAllAtom)
  const queryClient = useQueryClient()

  const [statuses, setStatuses] = useState<Record<string, LiveItemStatus>>({})
  const [checking, setChecking] = useState(false)

  // Stable key over item identities (storeId, productId, variantId) so changing
  // quantity inside the drawer does not re-trigger live network stock validation.
  const validationSig = useMemo(
    () =>
      items
        .map(i => `${i.key}:${i.sizeLabel}`)
        .sort()
        .join('|'),
    [items]
  )
  const itemsRef = useRef(items)
  useEffect(() => {
    itemsRef.current = items
  }, [items])

  // Live stock & price validation whenever the drawer opens or item identities change.
  useEffect(() => {
    const currentItems = itemsRef.current
    if (!open || !currentItems.length) {
      setChecking(false)
      return
    }

    let cancelled = false
    setChecking(true)

    const validate = async () => {
      const next: Record<string, LiveItemStatus> = {}

      const storeIds = [...new Set(currentItems.map(i => i.storeId))]
      const catalogByStore = new Map<string, StoreCatalog>()

      await Promise.all(
        storeIds.map(async storeId => {
          const cached = queryClient.getQueryData<StoreCatalog>([
            'catalog',
            storeId
          ])
          if (cached && !cached.partial) {
            catalogByStore.set(storeId, cached)
            return
          }
          try {
            const res = await fetch(
              `/api/catalog?id=${encodeURIComponent(storeId)}`
            )
            if (res.ok) {
              const data = (await res.json()) as StoreCatalog
              catalogByStore.set(storeId, data)
            }
          } catch {
            // Keep existing cart data when offline.
          }
        })
      )

      const inspectPromises: Promise<void>[] = []

      for (const item of currentItems) {
        const cat = catalogByStore.get(item.storeId)
        const prod = cat?.items.find(p => p.id === item.productId)

        // Always inspect matching catalog variant first (even for non-size variants).
        if (prod && item.storeKind !== 'omighty' && item.storeKind !== 'universal') {
          const variant = prod.variants.find(v => v.id === item.variantId)
          if (variant) {
            next[item.key] = {
              available: variant.available,
              livePriceCents: variant.priceCents
            }
            continue
          }
          next[item.key] = {
            available: prod.available,
            livePriceCents: prod.priceCents
          }
          continue
        }

        // For non-catalog-size stores (O-Mighty, Universal), validate via /api/inspect.
        if (item.storeKind === 'omighty' || item.storeKind === 'universal') {
          inspectPromises.push(
            (async () => {
              try {
                const res = await fetch(
                  `/api/inspect?u=${encodeURIComponent(item.url)}`
                )
                if (!res.ok) return
                const data = (await res.json()) as InspectResult
                const isDefaultSize =
                  !item.sizeLabel ||
                  item.sizeLabel.toLowerCase() === 'default'

                // Match by size label first, then variant ID. If a specific size
                // disappeared from live markup, mark it unavailable rather than
                // falsely falling back to `data.variants[0]`.
                const matched =
                  data.variants.find(
                    v =>
                      v.title.trim().toLowerCase() ===
                      item.sizeLabel.trim().toLowerCase()
                  ) ??
                  data.variants.find(v => String(v.id) === item.variantId) ??
                  (isDefaultSize ? data.variants[0] : undefined)

                if (matched) {
                  next[item.key] = {
                    available: matched.available,
                    livePriceCents:
                      matched.price > 0 ? matched.price : item.priceCents
                  }
                } else {
                  next[item.key] = {
                    available: false,
                    livePriceCents: null
                  }
                }
              } catch {
                // Non-blocking
              }
            })()
          )
        } else if (prod) {
          next[item.key] = {
            available: prod.available,
            livePriceCents: prod.priceCents
          }
        }
      }

      await Promise.all(inspectPromises)

      if (!cancelled) {
        setStatuses(next)
        setChecking(false)
      }
    }

    void validate()

    return () => {
      cancelled = true
    }
  }, [open, validationSig, queryClient])

  const shopifyGroupsWithUrls = groups
    .map(g => {
      const buyable = g.items.filter(i => statuses[i.key]?.available !== false)
      return {
        group: g,
        url:
          g.storeKind === 'shopify'
            ? buildShopifyCheckoutUrl(g.storeOrigin, buyable, {
                storefrontPage: true
              })
            : null
      }
    })
    .filter((x): x is { group: CartStoreGroup; url: string } => !!x.url)

  const liveGrandTotal = items.reduce(
    (sum, i) =>
      sum + (statuses[i.key]?.livePriceCents ?? i.priceCents) * i.qty,
    0
  )

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetContent className="w-full gap-0 p-0 sm:max-w-md" side="right">
        <SheetHeader className="border-b px-5 py-4">
          <div className="flex items-center justify-between pr-7">
            <div>
              <SheetTitle className="flex items-center gap-2 text-base">
                <ShoppingBag className="size-4 opacity-70" />
                Bag
                {count > 0 && (
                  <span className="text-muted-foreground text-xs font-normal tabular-nums">
                    ({count})
                  </span>
                )}
              </SheetTitle>
              <SheetDescription className="mt-0.5 text-xs">
                {checking
                  ? 'Checking live stock and prices…'
                  : groups.length > 0
                    ? `Across ${groups.length} ${groups.length === 1 ? 'store' : 'stores'}`
                    : 'Click any size on a product card to add it here.'}
              </SheetDescription>
            </div>

            {items.length > 0 && (
              <Button
                className="text-muted-foreground hover:text-destructive h-7 px-2 text-xs"
                onClick={() => clearAll()}
                size="sm"
                variant="ghost">
                Clear all
              </Button>
            )}
          </div>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {!items.length ? (
            <div className="flex h-full min-h-60 flex-col items-center justify-center gap-2 text-center">
              <div className="bg-muted text-muted-foreground grid size-11 place-items-center rounded-full">
                <ShoppingBag className="size-5" />
              </div>
              <p className="text-sm font-medium">Your bag is empty</p>
              <p className="text-muted-foreground max-w-xs text-xs">
                Tap a size pill on any card to collect picks across stores, then
                check out per store in one click.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3.5">
              {groups.map(group => (
                <StoreGroupCard
                  group={group}
                  key={group.storeId}
                  statuses={statuses}
                />
              ))}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <SheetFooter className="border-t px-5 py-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Estimated total</span>
              <span className="text-base font-semibold tabular-nums">
                {formatMoney(liveGrandTotal || grandTotal, 'USD')}
              </span>
            </div>

            {shopifyGroupsWithUrls.length >= 2 && (
              <Button
                className="mt-1 w-full"
                onClick={() => {
                  let blocked = 0
                  for (const entry of shopifyGroupsWithUrls) {
                    const win = window.open(entry.url, '_blank')
                    if (win) {
                      try {
                        win.opener = null
                      } catch {
                        // Cross-origin restriction
                      }
                    } else {
                      blocked++
                    }
                  }
                  if (blocked > 0) {
                    toast.warning(
                      `Browser blocked ${blocked} cart ${blocked === 1 ? 'tab' : 'tabs'}`,
                      {
                        description:
                          'Use the per-store Open cart buttons above to open each store.'
                      }
                    )
                  }
                }}
                size="sm">
                Open all {shopifyGroupsWithUrls.length} Shopify carts
                <ExternalLink className="size-3.5" />
              </Button>
            )}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}

export default CartDrawer
