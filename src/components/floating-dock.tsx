'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import {
  Check,
  Copy,
  ExternalLink,
  Minus,
  Plus,
  ScanSearch,
  ShoppingBag,
  Trash2,
  TriangleAlert,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import {
  addToCartAtom,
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
  normalizeStoreId,
  removeCartItemAtom,
  setCartQtyAtom,
  storeDisplayLabel,
  type CartItem,
  type CartStoreGroup,
  type StoreCatalog,
  type StoreKind
} from '~/lib'
import { cn } from '~/lib/utils'
import type { InspectResult, InspectVariant } from '~/pages/api/inspect'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Loader } from './ui/loader'

type DockTab = 'bag' | 'inspect'

interface LiveItemStatus {
  available: boolean
  livePriceCents: number | null
}

const inferInspectStoreKind = (result: InspectResult): StoreKind => {
  if (/o-mighty\.com/i.test(result.origin)) return 'omighty'
  if (result.variants.some(v => /\/cart\/\d+:\d+/.test(v.cartUrl))) {
    return 'shopify'
  }
  return 'universal'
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
    <li className={cn('flex gap-4 py-4', soldOut && 'opacity-65')}>
      <a
        className="bg-muted/50 relative aspect-3/4 w-[74px] shrink-0 overflow-hidden rounded-lg border"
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

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <a
              className="hover:text-primary line-clamp-2 text-[13.5px] leading-snug font-medium hover:underline"
              href={item.url}
              rel="noopener noreferrer"
              target="_blank">
              {item.title}
            </a>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              {switchableVariants && switchableVariants.length > 1 ? (
                <select
                  aria-label={`Change size for ${item.title}`}
                  className="border-border bg-background h-8 rounded-md border px-2 text-[12px] font-medium"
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
                <span className="text-muted-foreground text-[12px]">
                  {item.sizeLabel}
                </span>
              ) : null}

              {soldOut && (
                <span className="text-destructive inline-flex items-center gap-1 text-[12px] font-medium">
                  <TriangleAlert className="size-3.5" />
                  Sold out
                </span>
              )}

              {priceChanged && liveStatus?.livePriceCents !== null && (
                <span className="text-primary text-[12px] font-medium">
                  Now {formatMoney(liveStatus.livePriceCents, item.currency)}
                </span>
              )}
            </div>
          </div>

          <button
            aria-label={`Remove ${item.title}`}
            className="text-muted-foreground hover:text-destructive shrink-0 rounded-md p-1.5 transition-colors"
            onClick={() => remove(item.key)}
            type="button">
            <Trash2 className="size-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="border-border inline-flex items-center rounded-md border">
            <button
              aria-label="Decrease quantity"
              className="hover:bg-accent grid h-8 w-8 place-items-center transition-colors"
              onClick={() => setQty({ key: item.key, qty: item.qty - 1 })}
              type="button">
              <Minus className="size-3.5" />
            </button>
            <span className="min-w-8 text-center text-[13px] font-medium tabular-nums">
              {item.qty}
            </span>
            <button
              aria-label="Increase quantity"
              className="hover:bg-accent grid h-8 w-8 place-items-center transition-colors"
              onClick={() => setQty({ key: item.key, qty: item.qty + 1 })}
              type="button">
              <Plus className="size-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-3">
            {item.storeKind === 'woocommerce' && !soldOut && (
              <a
                className="text-primary text-[12.5px] font-medium hover:underline"
                href={buildWooCommerceItemUrl(
                  item.storeOrigin,
                  item.variantId,
                  item.qty,
                  item.url
                )}
                rel="noopener noreferrer"
                target="_blank">
                Add to store
              </a>
            )}

            {item.storeKind !== 'shopify' &&
              item.storeKind !== 'woocommerce' && (
                <a
                  className="text-muted-foreground hover:text-primary inline-flex items-center gap-1 text-[12.5px] hover:underline"
                  href={item.url}
                  rel="noopener noreferrer"
                  target="_blank">
                  Open
                  <ExternalLink className="size-3.5" />
                </a>
              )}

            <span className="text-[14px] font-semibold tabular-nums">
              {formatMoney(effectivePriceCents * item.qty, item.currency)}
            </span>
          </div>
        </div>
      </div>
    </li>
  )
}

function StoreGroupSection({
  group,
  statuses
}: {
  group: CartStoreGroup
  statuses: Record<string, LiveItemStatus>
}) {
  const clearStore = useSetAtom(clearCartStoreAtom)
  const [copied, setCopied] = useState(false)

  const buyableItems = group.items.filter(
    i => statuses[i.key]?.available !== false
  )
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

  const wooAddUrls =
    group.storeKind === 'woocommerce'
      ? buyableItems.map(i =>
          buildWooCommerceItemUrl(group.storeOrigin, i.variantId, i.qty, i.url)
        )
      : []

  const storeCartHref =
    group.storeKind === 'shopify'
      ? shopifyCheckoutUrl ??
        shopifyCartPageUrl ??
        `${group.storeOrigin.replace(/\/+$/, '')}/cart`
      : group.storeKind === 'woocommerce'
        ? wooAddUrls[0] ?? `${group.storeOrigin.replace(/\/+$/, '')}/cart`
        : buyableItems[0]?.url ?? group.storeOrigin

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

  const openUrls = (urls: string[]) => {
    let blocked = 0

    for (const url of urls) {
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

  const openAllItems = () => openUrls([...new Set(buyableItems.map(i => i.url))])
  const addAllWooItems = () => openUrls(wooAddUrls)

  return (
    <section className="px-5 py-4">
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <a
            className="hover:text-primary inline-flex max-w-full items-center gap-1.5 text-[14px] font-semibold hover:underline"
            href={storeCartHref}
            rel="noopener noreferrer"
            target="_blank"
            title={`Open ${group.storeName} cart`}>
            <span className="truncate">{group.storeName}</span>
            <ExternalLink className="size-3.5 shrink-0 opacity-50" />
          </a>
          <span className="text-muted-foreground shrink-0 text-[12px] tabular-nums">
            {group.itemCount} {group.itemCount === 1 ? 'item' : 'items'} ·{' '}
            {formatMoney(liveSubtotal, group.currency)}
          </span>
        </div>

        <button
          className="text-muted-foreground hover:text-destructive shrink-0 text-[12px] transition-colors"
          onClick={() => clearStore(group.storeId)}
          type="button">
          Clear
        </button>
      </div>

      <ul className="divide-border/60 divide-y">
        {group.items.map(item => (
          <CartItemRow
            item={item}
            key={item.key}
            liveStatus={statuses[item.key]}
          />
        ))}
      </ul>

      <div className="mt-2 flex flex-wrap items-center gap-2 pt-2">
        {group.storeKind === 'shopify' ? (
          shopifyCartPageUrl && shopifyCheckoutUrl ? (
            <>
              <Button
                asChild
                className="h-10 flex-1 rounded-lg text-[13px] font-medium">
                <a
                  href={shopifyCheckoutUrl}
                  rel="noopener noreferrer"
                  target="_blank">
                  Checkout on {group.storeName}
                  <ExternalLink className="size-3.5" />
                </a>
              </Button>

              <Button
                asChild
                className="h-10 rounded-lg px-3.5 text-[13px]"
                variant="outline">
                <a
                  href={shopifyCartPageUrl}
                  rel="noopener noreferrer"
                  target="_blank">
                  Store cart
                </a>
              </Button>

              <Button
                aria-label={`Copy ${group.storeName} checkout link`}
                className="size-10 rounded-lg"
                onClick={() => copyText(shopifyCheckoutUrl, 'Checkout link copied')}
                size="icon"
                variant="outline">
                {copied ? (
                  <Check className="text-success size-4" />
                ) : (
                  <Copy className="size-4" />
                )}
              </Button>
            </>
          ) : (
            <Button
              className="h-10 flex-1 rounded-lg text-[13px]"
              disabled>
              All items sold out
            </Button>
          )
        ) : group.storeKind === 'woocommerce' ? (
          <>
            {wooAddUrls.length <= 1 ? (
              <Button
                asChild
                className="h-10 flex-1 rounded-lg text-[13px] font-medium"
                disabled={!wooAddUrls.length}>
                <a
                  href={wooAddUrls[0] ?? storeCartHref}
                  rel="noopener noreferrer"
                  target="_blank">
                  Add &amp; open {group.storeName} cart
                  <ExternalLink className="size-3.5" />
                </a>
              </Button>
            ) : (
              <Button
                className="h-10 flex-1 rounded-lg text-[13px] font-medium"
                onClick={addAllWooItems}>
                Add {wooAddUrls.length} items to {group.storeName} cart
                <ExternalLink className="size-3.5" />
              </Button>
            )}

            <Button
              aria-label="Copy shopping list"
              className="size-10 rounded-lg"
              onClick={() =>
                copyText(formatShoppingListText(group), 'Shopping list copied')
              }
              size="icon"
              variant="outline">
              {copied ? (
                <Check className="text-success size-4" />
              ) : (
                <Copy className="size-4" />
              )}
            </Button>
          </>
        ) : (
          <>
            <Button
              className="h-10 flex-1 rounded-lg text-[13px] font-medium"
              disabled={!buyableItems.length}
              onClick={openAllItems}>
              Open {buyableItems.length}{' '}
              {buyableItems.length === 1 ? 'item' : 'items'}
              <ExternalLink className="size-3.5" />
            </Button>

            <Button
              aria-label="Copy shopping list"
              className="size-10 rounded-lg"
              onClick={() =>
                copyText(formatShoppingListText(group), 'Shopping list copied')
              }
              size="icon"
              variant="outline">
              {copied ? (
                <Check className="text-success size-4" />
              ) : (
                <Copy className="size-4" />
              )}
            </Button>
          </>
        )}
      </div>
    </section>
  )
}

function VariantRow({
  variant,
  result,
  onAdded
}: {
  variant: InspectVariant
  result: InspectResult
  onAdded: () => void
}) {
  const [copied, setCopied] = useState(false)
  const addToCart = useSetAtom(addToCartAtom)

  const copy = async () => {
    await navigator.clipboard.writeText(variant.cartUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const add = () => {
    const storeId = normalizeStoreId(result.origin) || result.origin
    const storeKind = inferInspectStoreKind(result)
    addToCart({
      storeId,
      storeName: storeDisplayLabel(storeId),
      storeKind,
      storeOrigin: result.origin,
      productId: result.handle,
      handle: result.handle,
      title: result.title,
      url: result.productUrl,
      image: '',
      variantId: String(variant.id),
      sizeLabel: variant.title,
      priceCents: variant.price,
      currency: 'USD',
      cartUrl: variant.cartUrl,
      availableVariants: result.variants.map(v => ({
        id: String(v.id),
        label: v.title,
        priceCents: v.price,
        available: v.available,
        cartUrl: v.cartUrl
      }))
    })
    toast.success(`Added ${variant.title} to bag`, {
      description: result.title,
      action: { label: 'View bag', onClick: onAdded }
    })
  }

  const statusLabel = variant.hidden
    ? 'Hidden'
    : variant.available
      ? 'In stock'
      : 'Sold out'

  return (
    <li className="py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-medium">{variant.title}</p>
          <p className="text-muted-foreground mt-0.5 text-[12px] tabular-nums">
            {formatMoney(variant.price, 'USD')}
            {variant.availableCount !== null &&
              ` · ${variant.availableCount} in warehouse`}
            {variant.inventoryQuantity !== null &&
              ` · ${variant.inventoryQuantity} on Shopify`}
          </p>
        </div>

        <span
          className={cn(
            'shrink-0 text-[12px] font-medium',
            variant.hidden
              ? 'text-primary'
              : variant.available
                ? 'text-success'
                : 'text-muted-foreground'
          )}>
          {statusLabel}
        </span>
      </div>

      {variant.available && (
        <div className="mt-2.5 flex items-center gap-2">
          <Button
            className="h-9 flex-1 rounded-lg text-[13px]"
            onClick={add}
            type="button">
            <ShoppingBag className="size-3.5" />
            Add to bag
          </Button>

          <Button
            asChild
            className="h-9 rounded-lg px-3 text-[13px]"
            variant="outline">
            <a href={variant.cartUrl} rel="noopener noreferrer" target="_blank">
              {variant.cartUrl === result.productUrl ? 'Open' : 'Cart'}
              <ExternalLink className="size-3.5" />
            </a>
          </Button>

          <Button
            aria-label="Copy link"
            className="size-9 rounded-lg"
            onClick={copy}
            size="icon"
            type="button"
            variant="outline">
            {copied ? (
              <Check className="text-success size-4" />
            ) : (
              <Copy className="size-4" />
            )}
          </Button>
        </div>
      )}
    </li>
  )
}

/**
 * Unified floating bottom-right glass dock combining Global Bag + Variant Inspector.
 * Opens as a comfortable, non-blocking floating popover (no dimmed backdrop or full-height sheet).
 */
export function FloatingDock() {
  const [bagOpen, setBagOpen] = useAtom(cartOpenAtom)
  const [tab, setTab] = useState<DockTab>('bag')
  const [dockOpen, setDockOpen] = useState(false)

  // Sync external `cartOpenAtom` triggers (`b` shortcut, toast "View bag") to open the Bag tab.
  useEffect(() => {
    if (bagOpen) {
      setTab('bag')
      setDockOpen(true)
    } else if (tab === 'bag') {
      setDockOpen(false)
    }
  }, [bagOpen, tab])

  const closeDock = () => {
    setDockOpen(false)
    setBagOpen(false)
  }

  const toggleTab = (next: DockTab) => {
    if (dockOpen && tab === next) {
      closeDock()
      return
    }
    setTab(next)
    setDockOpen(true)
    setBagOpen(next === 'bag')
  }

  useEffect(() => {
    if (!dockOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDockOpen(false)
        setBagOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dockOpen, setBagOpen])

  // --- Bag state & live validation ---
  const items = useAtomValue(cartItemsAtom)
  const count = useAtomValue(cartCountAtom)
  const grandTotal = useAtomValue(cartGrandTotalAtom)
  const groups = useAtomValue(cartGroupsAtom)
  const clearAll = useSetAtom(clearCartAllAtom)
  const queryClient = useQueryClient()

  const [statuses, setStatuses] = useState<Record<string, LiveItemStatus>>({})
  const [checking, setChecking] = useState(false)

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

  const bagVisible = dockOpen && tab === 'bag'

  useEffect(() => {
    const currentItems = itemsRef.current
    if (!bagVisible || !currentItems.length) {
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

        if (
          prod &&
          item.storeKind !== 'omighty' &&
          item.storeKind !== 'universal'
        ) {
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
                  item.sizeLabel.toLowerCase() === 'default' ||
                  item.sizeLabel.toLowerCase() === 'one size'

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
  }, [bagVisible, validationSig, queryClient])

  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])

  const shopifyGroupsWithUrls = groups
    .map(g => {
      const buyable = g.items.filter(i => statuses[i.key]?.available !== false)
      return {
        group: g,
        url:
          g.storeKind === 'shopify'
            ? buildShopifyCheckoutUrl(g.storeOrigin, buyable)
            : null
      }
    })
    .filter((x): x is { group: CartStoreGroup; url: string } => !!x.url)

  const liveGrandTotal = items.reduce(
    (sum, i) =>
      sum + (statuses[i.key]?.livePriceCents ?? i.priceCents) * i.qty,
    0
  )

  const displayCount = mounted ? count : 0
  const displayTotal = mounted ? liveGrandTotal || grandTotal : 0
  const previews = mounted
    ? items
        .map(i => i.image)
        .filter(Boolean)
        .slice(0, 3)
    : []

  const singleDirectCartUrl = mounted && groups.length === 1
    ? groups[0].storeKind === 'shopify'
      ? groups[0].shopifyCheckoutUrl
      : groups[0].storeKind === 'woocommerce' && groups[0].items.length === 1
        ? buildWooCommerceItemUrl(
            groups[0].storeOrigin,
            groups[0].items[0].variantId,
            groups[0].items[0].qty,
            groups[0].items[0].url
          )
        : null
    : null

  // --- Inspector state ---
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<InspectResult | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (dockOpen && tab === 'inspect') {
      inputRef.current?.focus()
    }
  }, [dockOpen, tab])

  const submitInspect = async (e: FormEvent) => {
    e.preventDefault()
    if (!url.trim() || loading) return

    setLoading(true)
    setError('')
    setResult(null)

    try {
      const res = await fetch(
        `/api/inspect?u=${encodeURIComponent(url.trim())}`
      )
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error ?? 'Something went wrong.')
      }
      setResult(json as InspectResult)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  const hiddenCount = result?.variants.filter(v => v.hidden).length ?? 0

  return (
    <>
      {dockOpen && (
        <div
          aria-label={tab === 'bag' ? 'Shopping bag' : 'Variant inspector'}
          className="bg-popover/96 text-popover-foreground fixed right-4 bottom-[4.75rem] z-50 flex max-h-[min(680px,calc(100dvh-6.75rem))] w-[min(460px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-xl sm:right-6 sm:bottom-[5.25rem]"
          role="dialog">
          <div className="flex items-center justify-between gap-3 border-b px-5 py-3.5">
            <div className="flex items-center gap-5">
              <button
                className={cn(
                  'relative flex items-center gap-2 pb-0.5 text-[14px] font-medium transition-colors',
                  tab === 'bag'
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                onClick={() => {
                  setTab('bag')
                  setBagOpen(true)
                }}
                type="button">
                <ShoppingBag className="size-4" />
                <span>Bag</span>
                {count > 0 && (
                  <span className="text-muted-foreground tabular-nums">
                    {count}
                  </span>
                )}
                {tab === 'bag' && (
                  <span className="bg-foreground absolute -bottom-3.5 left-0 right-0 h-[2px]" />
                )}
              </button>

              <button
                className={cn(
                  'relative flex items-center gap-2 pb-0.5 text-[14px] font-medium transition-colors',
                  tab === 'inspect'
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                onClick={() => {
                  setTab('inspect')
                  setBagOpen(false)
                }}
                type="button">
                <ScanSearch className="size-4" />
                <span>Inspect</span>
                {tab === 'inspect' && (
                  <span className="bg-foreground absolute -bottom-3.5 left-0 right-0 h-[2px]" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {tab === 'bag' && items.length > 0 && (
                <button
                  className="text-muted-foreground hover:text-destructive rounded-md px-2 py-1 text-[12px] transition-colors"
                  onClick={() => clearAll()}
                  type="button">
                  Clear all
                </button>
              )}

              <button
                aria-label="Close"
                className="text-muted-foreground hover:bg-foreground/10 hover:text-foreground grid size-8 place-items-center rounded-lg transition-colors"
                onClick={closeDock}
                type="button">
                <X className="size-4" />
              </button>
            </div>
          </div>

          {tab === 'bag' ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {checking && (
                  <p className="text-muted-foreground border-b px-5 py-2 text-[12px]">
                    Checking live stock and prices…
                  </p>
                )}

                {!items.length ? (
                  <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                    <ShoppingBag className="text-muted-foreground size-6 opacity-50" />
                    <p className="text-[14px] font-medium">Your bag is empty</p>
                    <p className="text-muted-foreground max-w-[260px] text-[12.5px] leading-relaxed">
                      Click any size or Add button on a product card to collect
                      items across stores.
                    </p>
                  </div>
                ) : (
                  <div className="divide-border divide-y">
                    {groups.map(group => (
                      <StoreGroupSection
                        group={group}
                        key={group.storeId}
                        statuses={statuses}
                      />
                    ))}
                  </div>
                )}
              </div>

              {items.length > 0 && (
                <div className="bg-muted/25 border-t px-5 py-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-muted-foreground text-[13px]">
                      Estimated total ({groups.length}{' '}
                      {groups.length === 1 ? 'store' : 'stores'})
                    </span>
                    <span className="text-[17px] font-semibold tabular-nums">
                      {formatMoney(
                        liveGrandTotal || grandTotal,
                        groups[0]?.currency || 'USD'
                      )}
                    </span>
                  </div>

                  {shopifyGroupsWithUrls.length >= 2 && (
                    <Button
                      className="mt-3 h-10 w-full rounded-lg text-[13px] font-medium"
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
                                'Use the per-store Open cart buttons above.'
                            }
                          )
                        }
                      }}>
                      Open all {shopifyGroupsWithUrls.length} Shopify carts
                      <ExternalLink className="size-3.5" />
                    </Button>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <form
                className="flex items-center gap-2.5 border-b px-5 py-3.5"
                onSubmit={submitInspect}>
                <Input
                  aria-label="Product URL"
                  className="h-10 text-[13px]"
                  onChange={e => setUrl(e.target.value)}
                  placeholder="store.com/products/handle"
                  ref={inputRef}
                  value={url}
                />
                <Button
                  className="h-10 rounded-lg px-4 text-[13px]"
                  disabled={loading}
                  type="submit">
                  {loading ? <Loader /> : 'Check'}
                </Button>
              </form>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
                {error && <p className="text-destructive text-[13px]">{error}</p>}

                {!error && !result && !loading && (
                  <p className="text-muted-foreground text-[13px] leading-relaxed">
                    Paste any product URL (Shopify, WooCommerce, O-Mighty, or
                    any store with variant markup) to check hidden or in-stock
                    sizes and add straight to your bag.
                  </p>
                )}

                {result && (
                  <>
                    <div className="border-b pb-3">
                      <p className="truncate text-[14px] font-medium">
                        {result.title}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-[12px]">
                        {result.variants.length} variant
                        {result.variants.length === 1 ? '' : 's'}
                        {hiddenCount > 0 &&
                          ` · ${hiddenCount} hidden but buyable`}
                      </p>
                    </div>

                    <ul className="divide-border/60 divide-y">
                      {result.variants.map(v => (
                        <VariantRow
                          key={v.id}
                          onAdded={() => {
                            setTab('bag')
                            setBagOpen(true)
                          }}
                          result={result}
                          variant={v}
                        />
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Unified bottom-right floating liquid-glass dock: Bag + direct cart link + Variant Inspector */}
      <div
        className="glass fixed right-4 bottom-4 z-50 flex items-center rounded-full p-1.5 sm:right-6 sm:bottom-6"
        data-slot="dock">
        <button
          aria-label={count > 0 ? `Open bag (${count} items)` : 'Open bag'}
          className={cn(
            'flex h-10 items-center gap-2.5 rounded-full px-3.5 text-[13px] font-medium transition-colors',
            dockOpen && tab === 'bag' && 'bg-foreground/10'
          )}
          onClick={() => toggleTab('bag')}
          title="Bag (b)"
          type="button">
          {previews.length > 0 ? (
            <span className="flex -space-x-2">
              {previews.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  alt=""
                  className="border-background bg-muted size-7 rounded-full border object-cover"
                  decoding="async"
                  key={`${src}-${i}`}
                  loading="lazy"
                  src={src}
                />
              ))}
            </span>
          ) : (
            <ShoppingBag className="size-4 opacity-80" />
          )}

          <span className="tabular-nums">
            {displayCount > 0 ? (
              <>
                Bag <span className="opacity-55">·</span> {displayCount}
                {totalLabel(displayTotal, groups)}
              </>
            ) : (
              'Bag'
            )}
          </span>
        </button>

        {singleDirectCartUrl && (
          <a
            aria-label={`Checkout on ${groups[0].storeName}`}
            className="border-border/50 hover:bg-primary hover:text-primary-foreground flex h-10 items-center gap-1.5 border-l px-3 text-[13px] font-medium transition-colors"
            href={singleDirectCartUrl}
            rel="noopener noreferrer"
            target="_blank"
            title={`Open prefilled checkout on ${groups[0].storeName}`}>
            <span className="hidden sm:inline">Checkout</span>
            <ExternalLink className="size-3.5" />
          </a>
        )}

        <button
          aria-label={
            dockOpen && tab === 'inspect'
              ? 'Close variant inspector'
              : 'Open variant inspector'
          }
          className={cn(
            'border-border/50 grid h-10 w-10 place-items-center rounded-r-full border-l transition-colors',
            dockOpen && tab === 'inspect' && 'bg-foreground/10'
          )}
          onClick={() => toggleTab('inspect')}
          title="Variant inspector"
          type="button">
          {dockOpen && tab === 'inspect' ? (
            <X className="size-4" />
          ) : (
            <ScanSearch className="size-4 opacity-80" />
          )}
        </button>
      </div>
    </>
  )
}

const totalLabel = (cents: number, groups: CartStoreGroup[]) =>
  cents > 0 ? (
    <>
      {' '}
      <span className="opacity-55">·</span>{' '}
      {formatMoney(cents, groups[0]?.currency || 'USD')}
    </>
  ) : null

export default FloatingDock
