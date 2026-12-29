'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useAtomValue, useSetAtom } from 'jotai'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus
} from 'lucide-react'
import Image from 'next/image'
import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  addToCartAtom,
  cartItemsAtom,
  cartOpenAtom,
  cartQtyByKeyAtom,
  formatMoney,
  isShopifyCdnUrl,
  makeCartKey,
  relTime,
  type CompactProduct,
  type CompactVariant,
  type SortField,
  type StoreKind
} from '~/lib'
import { cn } from '~/lib/utils'
import type { InspectResult } from '~/pages/api/inspect'
import { Badge } from '../ui/badge'
import { Card, CardContent } from '../ui/card'
import { Loader } from '../ui/loader'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger
} from '../ui/popover'

export interface ItemProps {
  product: CompactProduct
  storeName: string
  storeKind: StoreKind
  storeOrigin: string
  sortField?: SortField
  priority?: boolean
}

const imageSrc = (src: string, width: number) =>
  isShopifyCdnUrl(src)
    ? `${src}${src.includes('?') ? '&' : '?'}width=${width}`
    : src

const PHOTO_SIZES =
  '(max-width: 640px) calc(100vw - 32px), (max-width: 1024px) calc(50vw - 36px), 316px'

const shopifySrcSet = (src: string) =>
  isShopifyCdnUrl(src)
    ? [320, 480, 640, 800].map(w => `${imageSrc(src, w)} ${w}w`).join(', ')
    : undefined

const CHIP = 'bg-background/85 shadow-2xs'

const PILL = cn(
  'inline-flex h-6 min-w-6 items-center justify-center rounded-full border border-border/60 px-2 text-xs font-medium transition-colors',
  CHIP
)

function PhotoFrame({
  src,
  title,
  isLcpCandidate,
  isSecondary
}: {
  src: string
  title: string
  isLcpCandidate: boolean
  isSecondary: boolean
}) {
  const isShopify = isShopifyCdnUrl(src)

  return (
    <div className="relative aspect-3/4 w-full overflow-hidden">
      <div className="card-window absolute inset-0">
        {isShopify ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={title}
            className="absolute inset-0 size-full object-contain object-center"
            decoding="async"
            fetchPriority={
              isLcpCandidate ? 'high' : isSecondary ? 'low' : undefined
            }
            loading={isLcpCandidate ? 'eager' : 'lazy'}
            sizes={PHOTO_SIZES}
            src={imageSrc(src, 800)}
            srcSet={shopifySrcSet(src)}
          />
        ) : (
          <Image
            alt={title}
            className="object-contain object-center"
            decoding="async"
            fetchPriority={
              isLcpCandidate ? 'high' : isSecondary ? 'low' : undefined
            }
            fill
            loading={isLcpCandidate ? 'eager' : 'lazy'}
            quality={75}
            sizes={PHOTO_SIZES}
            src={src}
          />
        )}
      </div>
    </div>
  )
}

/**
 * Native CSS Scroll Snap photo gallery mounted lazily only when the user
 * hovers, focuses, or touches a multi-photo card (zero Embla JS overhead).
 */
function ProductPhotos({
  images,
  title,
  priority = false
}: {
  images: string[]
  title: string
  priority?: boolean
}) {
  const [engaged, setEngaged] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const trackRef = useRef<HTMLDivElement>(null)
  const rafRef = useRef<number>(0)
  const multi = images.length > 1

  const engage = useCallback(() => {
    if (multi && !engaged) {
      setEngaged(true)
    }
  }, [multi, engaged])

  const scrollToSlide = useCallback(
    (nextIdx: number) => {
      const track = trackRef.current
      if (!track) return
      const wrapped = (nextIdx + images.length) % images.length
      setActiveIdx(wrapped)
      const reduceMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches
      track.scrollTo({
        left: wrapped * track.clientWidth,
        behavior: reduceMotion ? 'auto' : 'smooth'
      })
    },
    [images.length]
  )

  const onScroll = useCallback(() => {
    if (rafRef.current) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      const track = trackRef.current
      if (!track || !track.clientWidth) return
      const idx = Math.round(track.scrollLeft / track.clientWidth)
      setActiveIdx(Math.max(0, Math.min(images.length - 1, idx)))
    })
  }, [images.length])

  if (!images.length) {
    return <div className="bg-muted/60 size-full" />
  }

  if (!multi || !engaged) {
    return (
      <div
        className="size-full"
        onFocusCapture={engage}
        onPointerEnter={engage}
        onTouchStart={engage}>
        <PhotoFrame
          isLcpCandidate={priority}
          isSecondary={false}
          src={images[0]}
          title={title}
        />
      </div>
    )
  }

  return (
    <div
      aria-label={`${title} photos`}
      aria-roledescription="carousel"
      className="relative size-full">
      <div
        className="no-scrollbar flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        onScroll={onScroll}
        ref={trackRef}
        style={{ touchAction: 'manipulation' }}>
        {images.map((src, index) => (
          <div
            aria-label={`${index + 1} of ${images.length}`}
            aria-roledescription="slide"
            className="w-full shrink-0 snap-center"
            key={src}
            role="group">
            <PhotoFrame
              isLcpCandidate={priority && index === 0}
              isSecondary={index > 0}
              src={src}
              title={title}
            />
          </div>
        ))}
      </div>

      <div className="pointer-events-none absolute inset-x-2 top-1/2 z-20 flex -translate-y-1/2 items-center justify-between opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <button
          aria-label="Previous photo"
          className={cn(
            'pointer-events-auto grid size-7 place-items-center rounded-full border border-border/60 transition-colors hover:border-primary/60',
            CHIP
          )}
          onClick={() => scrollToSlide(activeIdx - 1)}
          type="button">
          <ChevronLeft className="size-4" />
        </button>

        <button
          aria-label="Next photo"
          className={cn(
            'pointer-events-auto grid size-7 place-items-center rounded-full border border-border/60 transition-colors hover:border-primary/60',
            CHIP
          )}
          onClick={() => scrollToSlide(activeIdx + 1)}
          type="button">
          <ChevronRight className="size-4" />
        </button>
      </div>

      <span
        aria-live="polite"
        className={cn(
          'pointer-events-none absolute top-11 right-3 z-20 rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums opacity-0 transition-opacity group-hover:opacity-100',
          CHIP
        )}>
        {activeIdx + 1}/{images.length}
      </span>
    </div>
  )
}

/**
 * Quick-add for stores without catalog-level sizes (O-Mighty, Universal).
 * Fetches live sizes via `/api/inspect` on click:
 * - If 0 or 1 available size (e.g. O/S, One Size, Default), adds immediately with zero popover.
 * - Only opens the size picker popover when 2+ available sizes exist.
 */
function InspectQuickAdd({
  product,
  storeName,
  storeKind,
  storeOrigin
}: {
  product: CompactProduct
  storeName: string
  storeKind: StoreKind
  storeOrigin: string
}) {
  const [open, setOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [liveVariants, setLiveVariants] = useState<
    InspectResult['variants'] | null
  >(null)
  const addToCart = useSetAtom(addToCartAtom)
  const setCartOpen = useSetAtom(cartOpenAtom)
  const cartItems = useAtomValue(cartItemsAtom)
  const queryClient = useQueryClient()

  const inBagQty = useMemo(
    () =>
      cartItems
        .filter(
          i => i.storeId === product.storeId && i.productId === product.id
        )
        .reduce((sum, i) => sum + i.qty, 0),
    [cartItems, product.storeId, product.id]
  )

  const addPickedVariant = (
    v: InspectResult['variants'][number],
    all: InspectResult['variants']
  ) => {
    const variants = all.map(item => ({
      id: String(item.id),
      label: item.title,
      priceCents: item.price > 0 ? item.price : product.priceCents,
      available: item.available,
      cartUrl: item.cartUrl || product.url
    }))

    addToCart({
      storeId: product.storeId,
      storeName,
      storeKind,
      storeOrigin,
      productId: product.id,
      handle: product.handle,
      title: product.title,
      url: product.url,
      image: product.images[0] ?? '',
      variantId: String(v.id),
      sizeLabel: v.title,
      priceCents: v.price > 0 ? v.price : product.priceCents,
      currency: product.currency,
      cartUrl: v.cartUrl || product.url,
      availableVariants: variants
    })

    setOpen(false)
    const labelPart =
      v.title && v.title !== 'Default' && v.title !== 'Default Title'
        ? ` (${v.title})`
        : ''
    toast.success(`Added to bag${labelPart}`, {
      description: product.title,
      action: {
        label: 'View bag',
        onClick: () => setCartOpen(true)
      }
    })
  }

  const addDefault = () => {
    const v = product.variants[0]
    addToCart({
      storeId: product.storeId,
      storeName,
      storeKind,
      storeOrigin,
      productId: product.id,
      handle: product.handle,
      title: product.title,
      url: product.url,
      image: product.images[0] ?? '',
      variantId: v?.id ?? `${product.id}-default`,
      sizeLabel: 'One Size',
      priceCents: product.priceCents,
      currency: product.currency,
      cartUrl: v?.cartUrl ?? product.url
    })
    setOpen(false)
    toast.success('Added to bag', {
      description: product.title,
      action: {
        label: 'View bag',
        onClick: () => setCartOpen(true)
      }
    })
  }

  const handleTriggerClick = async () => {
    if (checking) return
    if (open) {
      setOpen(false)
      return
    }

    setChecking(true)
    try {
      const data = await queryClient.fetchQuery<InspectResult>({
        queryKey: ['inspect', product.url],
        staleTime: 5 * 60_000,
        queryFn: async () => {
          const res = await fetch(
            `/api/inspect?u=${encodeURIComponent(product.url)}`
          )
          const json = await res.json()
          if (!res.ok) {
            throw new Error(json?.error ?? 'Could not load sizes')
          }
          return json as InspectResult
        }
      })

      const variants = data.variants ?? []
      const available = variants.filter(v => v.available)

      if (variants.length === 0) {
        addDefault()
      } else if (available.length === 0) {
        toast.error('Sold out', { description: product.title })
      } else if (available.length === 1) {
        // Single size / O/S / One Size -> add automatically with zero popover!
        addPickedVariant(available[0], variants)
      } else {
        setLiveVariants(variants)
        setOpen(true)
      }
    } catch {
      // Fallback: auto-add default item so the user is never blocked by inspect errors.
      addDefault()
    } finally {
      setChecking(false)
    }
  }

  if (!product.available) {
    return (
      <span className={cn(PILL, 'text-muted-foreground line-through opacity-60')}>
        Sold out
      </span>
    )
  }

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverAnchor asChild>
        <button
          className={cn(
            PILL,
            inBagQty > 0
              ? 'border-primary bg-primary/15 text-primary pointer-events-auto gap-1'
              : 'hover:border-primary hover:text-primary pointer-events-auto gap-1'
          )}
          disabled={checking}
          onClick={e => {
            e.preventDefault()
            void handleTriggerClick()
          }}
          title="Add to bag"
          type="button">
          {checking ? (
            <Loader />
          ) : inBagQty > 0 ? (
            <Check className="size-3" />
          ) : (
            <Plus className="size-3" />
          )}
          <span>
            {checking
              ? 'Adding…'
              : inBagQty > 0
                ? inBagQty > 1
                  ? `In bag ×${inBagQty}`
                  : 'In bag'
                : 'Add'}
          </span>
        </button>
      </PopoverAnchor>

      <PopoverContent
        align="start"
        className="w-56 p-2.5"
        side="top"
        sideOffset={6}>
        <p className="text-muted-foreground mb-2 text-xs font-medium">
          Select size
        </p>

        <div className="flex flex-wrap gap-1.5">
          {(liveVariants ?? []).map(v => (
            <button
              className={cn(
                'h-7 min-w-8 rounded-md border px-2 text-xs font-medium transition-colors',
                v.available
                  ? 'border-border hover:border-primary hover:bg-primary/10 hover:text-primary'
                  : 'text-muted-foreground border-border/50 line-through opacity-50'
              )}
              disabled={!v.available}
              key={v.id}
              onClick={() => addPickedVariant(v, liveVariants ?? [])}
              type="button">
              {v.title}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

const resolveVariantCartUrl = (
  v: CompactVariant,
  product: CompactProduct,
  storeKind: StoreKind,
  storeOrigin: string
): string => {
  if (v.cartUrl) return v.cartUrl
  if (storeKind === 'shopify' && /^\d+$/.test(v.id)) {
    return `${storeOrigin}/cart/${v.id}:1`
  }
  return product.url
}

/**
 * Local quick-add for catalog-backed stores (Shopify, WooCommerce, Squarespace,
 * Big Cartel) whose items have no size axis (e.g. bags, jewelry, one-option goods).
 * Adds directly without making any `/api/inspect` request.
 */
function DirectCatalogQuickAdd({
  product,
  storeName,
  storeKind,
  storeOrigin
}: {
  product: CompactProduct
  storeName: string
  storeKind: StoreKind
  storeOrigin: string
}) {
  const [open, setOpen] = useState(false)
  const addToCart = useSetAtom(addToCartAtom)
  const setCartOpen = useSetAtom(cartOpenAtom)
  const cartQtyByKey = useAtomValue(cartQtyByKeyAtom)

  if (!product.available) {
    return (
      <span className={cn(PILL, 'text-muted-foreground line-through opacity-60')}>
        Sold out
      </span>
    )
  }

  const allVariantOptions = product.variants.map(v => ({
    id: v.id,
    label: v.label,
    priceCents: v.priceCents || product.priceCents,
    available: v.available,
    cartUrl: resolveVariantCartUrl(v, product, storeKind, storeOrigin)
  }))

  const addVariant = (v: CompactVariant) => {
    addToCart({
      storeId: product.storeId,
      storeName,
      storeKind,
      storeOrigin,
      productId: product.id,
      handle: product.handle,
      title: product.title,
      url: product.url,
      image: product.images[0] ?? '',
      variantId: v.id,
      sizeLabel: v.label,
      priceCents: v.priceCents || product.priceCents,
      currency: product.currency,
      cartUrl: resolveVariantCartUrl(v, product, storeKind, storeOrigin),
      availableVariants: allVariantOptions
    })
    setOpen(false)
    toast.success(
      v.label && v.label !== 'Default'
        ? `Added ${v.label} to bag`
        : 'Added to bag',
      {
        description: product.title,
        action: {
          label: 'View bag',
          onClick: () => setCartOpen(true)
        }
      }
    )
  }

  const namedVariants = product.variants.filter(
    v => v.label && v.label !== 'Default'
  )

  if (namedVariants.length <= 1) {
    const primary =
      product.variants.find(v => v.available) ?? product.variants[0]
    if (!primary) return null
    const qty =
      cartQtyByKey.get(makeCartKey(product.storeId, product.id, primary.id)) ??
      0
    const inBag = qty > 0

    return (
      <button
        className={cn(
          PILL,
          inBag
            ? 'border-primary bg-primary/15 text-primary pointer-events-auto gap-1'
            : 'hover:border-primary hover:text-primary pointer-events-auto gap-1'
        )}
        onClick={() => addVariant(primary)}
        title="Add to bag"
        type="button">
        {inBag ? <Check className="size-3" /> : <Plus className="size-3" />}
        <span>{inBag ? (qty > 1 ? `In bag ×${qty}` : 'In bag') : 'Add'}</span>
      </button>
    )
  }

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <button
          className={cn(
            PILL,
            'hover:border-primary hover:text-primary pointer-events-auto gap-1'
          )}
          title="Pick option & add to bag"
          type="button">
          <Plus className="size-3" />
          <span>Add</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-56 p-2.5"
        side="top"
        sideOffset={6}>
        <p className="text-muted-foreground mb-2 text-xs font-medium">
          Select option
        </p>
        <div className="flex flex-wrap gap-1.5">
          {namedVariants.map(v => (
            <button
              className={cn(
                'h-7 min-w-8 rounded-md border px-2 text-xs font-medium transition-colors',
                v.available
                  ? 'border-border hover:border-primary hover:bg-primary/10 hover:text-primary'
                  : 'text-muted-foreground border-border/50 line-through opacity-50'
              )}
              disabled={!v.available}
              key={v.id}
              onClick={() => addVariant(v)}
              type="button">
              {v.label}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function Item({
  product,
  storeName,
  storeKind,
  storeOrigin,
  sortField = 'arrived',
  priority = false
}: ItemProps) {
  const addToCart = useSetAtom(addToCartAtom)
  const setCartOpen = useSetAtom(cartOpenAtom)
  const cartQtyByKey = useAtomValue(cartQtyByKeyAtom)

  const revised =
    sortField === 'revised' && product.revisedSec > product.arrivedSec
  const atSec = revised ? product.revisedSec : product.arrivedSec

  // Deduplicate display size pills (available wins if multi-color shares a size label).
  const sizePills = useMemo(() => {
    if (!product.sizesKnown) return [] as CompactVariant[]
    const byLabel = new Map<string, CompactVariant>()
    for (const v of product.variants) {
      const label = v.label.trim()
      if (!label || label === 'Default') continue
      const existing = byLabel.get(label)
      if (!existing || (v.available && !existing.available)) {
        byLabel.set(label, v)
      }
    }
    return [...byLabel.values()]
  }, [product.sizesKnown, product.variants])

  const allVariantOptions = useMemo(
    () =>
      sizePills.map(v => ({
        id: v.id,
        label: v.label,
        priceCents: v.priceCents || product.priceCents,
        available: v.available,
        cartUrl: resolveVariantCartUrl(v, product, storeKind, storeOrigin)
      })),
    [sizePills, product, storeKind, storeOrigin]
  )

  const handleSizeClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    v: CompactVariant
  ) => {
    if (!v.available) return

    const cartUrl = resolveVariantCartUrl(v, product, storeKind, storeOrigin)

    // Cmd/Ctrl + click opens the external storefront cart link directly.
    if (e.metaKey || e.ctrlKey) {
      window.open(cartUrl, '_blank', 'noopener,noreferrer')
      return
    }

    addToCart({
      storeId: product.storeId,
      storeName,
      storeKind,
      storeOrigin,
      productId: product.id,
      handle: product.handle,
      title: product.title,
      url: product.url,
      image: product.images[0] ?? '',
      variantId: v.id,
      sizeLabel: v.label,
      priceCents: v.priceCents || product.priceCents,
      currency: product.currency,
      cartUrl,
      availableVariants: allVariantOptions
    })

    toast.success(`Added ${v.label} to bag`, {
      description: product.title,
      action: {
        label: 'View bag',
        onClick: () => setCartOpen(true)
      }
    })
  }

  return (
    <Card className="card-window-scope group gap-0 overflow-hidden py-0 shadow-none">
      <CardContent className="px-0">
        <div className="bg-muted/40 relative aspect-3/4 w-full">
          <ProductPhotos
            images={product.images}
            priority={priority}
            title={product.title}
          />

          <div className="pointer-events-none absolute inset-0 z-10">
            <p
              className={cn(
                'text-foreground absolute top-3 left-3 max-w-[calc(100%-5.5rem)] truncate rounded-full px-2.5 py-1 text-xs tracking-wide',
                CHIP
              )}>
              {storeName}
            </p>

            {product.priceCents > 0 && (
              <Badge
                className="absolute top-3 right-3 shadow-2xs"
                variant="success">
                {formatMoney(product.priceCents, product.currency)}
              </Badge>
            )}

            <div className="absolute inset-x-3 bottom-3 flex flex-col gap-2">
              <div className={cn('rounded-lg px-2.5 py-2', CHIP)}>
                <a
                  className="hover:text-primary pointer-events-auto inline text-sm leading-snug font-medium hover:underline"
                  href={product.url}
                  rel="noopener noreferrer"
                  target="_blank">
                  {product.title}
                  <ExternalLink className="ml-1 inline size-3.5 -translate-y-px opacity-50" />
                </a>
                {atSec > 0 && (
                  <p
                    className="text-muted-foreground mt-0.5 text-xs"
                    suppressHydrationWarning>
                    {revised ? 'updated' : 'added'}{' '}
                    {relTime(new Date(atSec * 1000))}
                  </p>
                )}
              </div>

              <div className="flex min-h-6 flex-wrap gap-1.5">
                {product.sizesKnown && sizePills.length > 0 ? (
                  sizePills.map(v => {
                    const qty =
                      cartQtyByKey.get(
                        makeCartKey(product.storeId, product.id, v.id)
                      ) ?? 0
                    const inBag = qty > 0

                    return (
                      <button
                        aria-label={
                          v.available
                            ? `Add size ${v.label} to bag`
                            : `Size ${v.label} sold out`
                        }
                        className={cn(
                          PILL,
                          v.available
                            ? inBag
                              ? 'border-primary bg-primary/15 text-primary pointer-events-auto gap-0.5'
                              : 'hover:border-primary hover:text-primary pointer-events-auto'
                            : 'text-muted-foreground line-through opacity-60'
                        )}
                        disabled={!v.available}
                        key={v.id}
                        onClick={e => handleSizeClick(e, v)}
                        title={
                          v.available
                            ? `Add ${v.label} to bag (⌘/Ctrl+click to open store)`
                            : `${v.label} — sold out`
                        }
                        type="button">
                        {inBag && <Check className="size-3" />}
                        <span>{v.label}</span>
                        {qty > 1 && (
                          <span className="text-[10px] opacity-80">
                            ×{qty}
                          </span>
                        )}
                      </button>
                    )
                  })
                ) : storeKind === 'omighty' || storeKind === 'universal' ? (
                  <InspectQuickAdd
                    product={product}
                    storeKind={storeKind}
                    storeName={storeName}
                    storeOrigin={storeOrigin}
                  />
                ) : (
                  <DirectCatalogQuickAdd
                    product={product}
                    storeKind={storeKind}
                    storeName={storeName}
                    storeOrigin={storeOrigin}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default memo(Item)
