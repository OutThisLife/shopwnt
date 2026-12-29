'use client'

import { ExternalLink } from 'lucide-react'
import Image from 'next/image'
import { memo, useCallback, useEffect, useState } from 'react'
import type { Product, SizePill } from '~/../types'
import {
  arrivedAt,
  isShopifyCdnUrl,
  relTime,
  revisedAt,
  wasRevised,
  type SortField
} from '~/lib'
import { useBrandName } from '~/lib/use-brand'
import { cn } from '~/lib/utils'
import { Badge } from '../ui/badge'
import { Card, CardContent } from '../ui/card'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi
} from '../ui/carousel'

type ItemProps = Partial<Product> & {
  sortField?: SortField
  priority?: boolean
  defer?: boolean
}

/** Only Shopify CDN URLs accept `?width=...`; leave other store image URLs intact. */
const imageSrc = (src: string, width: number) =>
  isShopifyCdnUrl(src)
    ? `${src}${src.includes('?') ? '&' : '?'}width=${width}`
    : src

const PHOTO_SIZES = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'

const shopifySrcSet = (src: string) =>
  isShopifyCdnUrl(src)
    ? [400, 640, 960].map(w => `${imageSrc(src, w)} ${w}w`).join(', ')
    : undefined

/** Frosted chip shared by everything that floats on the photo. Avoids
 *  per-chip backdrop-filter blur over scroll-animated photos (which stacked
 *  ~700 live GPU blur passes across the grid). */
const CHIP = 'bg-background/85 shadow-2xs'

/** Shared chrome for a size pill; state classes are layered per pill. */
const PILL = cn(
  'inline-flex h-6 min-w-6 items-center justify-center rounded-full border border-border/60 px-2 text-xs font-medium transition-colors',
  CHIP
)

/**
 * One pill per size, in catalog order.
 *
 * Shopify carries option values on variant option1/2/3, positionally matching
 * the product's `options`, so the size lives in whichever slot the size option
 * occupies. Where two variants share a label the available one wins the pill,
 * but the first cart URL is kept so a sold-out size still links somewhere.
 */
const sizesOf = (
  options: Product['options'],
  variants: Product['variants']
): SizePill[] => {
  const idx = (options ?? []).findIndex(
    o => `${o?.name ?? ''}`.toLowerCase() === 'size'
  )

  if (idx < 0) {
    return []
  }

  const byLabel = new Map<string, SizePill>()

  for (const v of variants ?? []) {
    const label = [v.option1, v.option2, v.option3][idx]?.trim()
    const hit = label && byLabel.get(label)

    if (label && (!hit || (v.available && !hit.available))) {
      byLabel.set(label, {
        label,
        cartUrl: v.cartUrl ?? undefined,
        available: !!v.available
      })
    }
  }

  return [...byLabel.values()]
}

function PhotoFrame({
  img,
  title,
  isLcpCandidate,
  isHiddenSlide
}: {
  img: Product['images'][number]
  title: string
  isLcpCandidate: boolean
  isHiddenSlide: boolean
}) {
  const isShopify = isShopifyCdnUrl(img.src)

  return (
    <div className="relative aspect-3/4 w-full overflow-hidden">
      <div className="card-window absolute inset-0">
        {isShopify ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              aria-hidden
              alt=""
              className="absolute inset-0 size-full scale-110 object-cover opacity-[0.07] saturate-75"
              decoding="async"
              fetchPriority="low"
              loading="lazy"
              src={imageSrc(img.src, 64)}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={title}
              className="absolute inset-0 size-full object-contain object-center"
              decoding={isLcpCandidate ? 'sync' : 'async'}
              fetchPriority={
                isLcpCandidate ? 'high' : isHiddenSlide ? 'low' : undefined
              }
              loading={isLcpCandidate || isHiddenSlide ? 'eager' : 'lazy'}
              sizes={PHOTO_SIZES}
              src={imageSrc(img.src, 960)}
              srcSet={shopifySrcSet(img.src)}
            />
          </>
        ) : (
          <Image
            alt={title}
            className="object-contain object-center"
            fetchPriority={
              isLcpCandidate ? 'high' : isHiddenSlide ? 'low' : undefined
            }
            fill
            loading={isLcpCandidate || isHiddenSlide ? 'eager' : 'lazy'}
            quality={75}
            sizes={PHOTO_SIZES}
            src={img.src}
          />
        )}
      </div>
    </div>
  )
}

const CAROUSEL_OPTS = { loop: true, watchDrag: true } as const

/** Keep slide geometry, skip Embla on single-photo cards, and warm nearby slides on intent. */
function ProductPhotos({
  images,
  title,
  priority = false
}: Pick<Product, 'images' | 'title'> & { priority?: boolean }) {
  const [api, setApi] = useState<CarouselApi>()
  const [loaded, setLoaded] = useState(() => new Set([0]))
  const multi = images.length > 1

  const warmPhotos = useCallback(() => {
    if (!images.length) {
      return
    }

    const at = api?.selectedScrollSnap() ?? 0
    const nearby = [
      at,
      (at + 1) % images.length,
      (at + images.length - 1) % images.length
    ]

    setLoaded(current =>
      nearby.every(i => current.has(i))
        ? current
        : new Set([...current, ...nearby])
    )
  }, [api, images.length])

  useEffect(() => {
    if (!api) {
      return
    }

    api.on('select', warmPhotos)

    return () => {
      api.off('select', warmPhotos)
    }
  }, [api, warmPhotos])

  if (!images.length) {
    return <div className="bg-muted/60 size-full" />
  }

  if (!multi) {
    return (
      <PhotoFrame
        img={images[0]}
        isHiddenSlide={false}
        isLcpCandidate={priority}
        title={title ?? ''}
      />
    )
  }

  return (
    <Carousel
      className="size-full"
      onFocusCapture={warmPhotos}
      onPointerEnter={e => {
        if (e.pointerType === 'mouse') {
          warmPhotos()
        }
      }}
      opts={CAROUSEL_OPTS}
      setApi={setApi}>
      <CarouselContent className="ml-0 h-full">
        {images.map((img, index) => (
          <CarouselItem className="pl-0" key={img.src}>
            {loaded.has(index) ? (
              <PhotoFrame
                img={img}
                isHiddenSlide={index > 0}
                isLcpCandidate={priority && index === 0}
                title={title ?? ''}
              />
            ) : (
              <div className="relative aspect-3/4 w-full overflow-hidden" />
            )}
          </CarouselItem>
        ))}
      </CarouselContent>

      <div className="opacity-0 transition-opacity group-hover:opacity-100">
        <CarouselPrevious className={CHIP} />
        <CarouselNext className={CHIP} />
      </div>
    </Carousel>
  )
}

function Item({
  title,
  url,
  vendor,
  price: listPrice,
  images = [],
  options = [],
  variants = [],
  sizes: serverSizes,
  created_at,
  published_at,
  updated_at,
  sortField = 'arrived',
  priority = false,
  defer = false
}: ItemProps) {
  const price = Number(listPrice)
  const { name: vendorName, resolving: resolvingVendor } = useBrandName(
    vendor ?? ''
  )

  // Show the moment the current sort actually ordered by, so the stamp always
  // explains the position. Price sorts have no moment of their own, so they
  // fall back to arrival.
  const stamps = { created_at, published_at, updated_at }
  const revised = sortField === 'revised' && wasRevised(stamps)
  const at = revised ? revisedAt(stamps) : arrivedAt(stamps)

  const sizes = serverSizes ?? sizesOf(options, variants)

  return (
    <Card
      className={cn(
        'card-window-scope group gap-0 overflow-hidden py-0 shadow-none',
        defer && 'card-deferred'
      )}>
      <CardContent className="px-0">
        {/* Card is the photo — meta floats on it, no footer band. */}
        <div className="bg-muted/40 relative aspect-3/4 w-full">
          <ProductPhotos
            images={images}
            priority={priority}
            title={title ?? ''}
          />

          {/* pointer-events-none so carousel arrows still work; links opt back in. */}
          <div className="pointer-events-none absolute inset-0 z-10">
            {vendor && (
              <p
                className={cn(
                  'text-foreground absolute top-3 left-3 max-w-[calc(100%-5.5rem)] rounded-full px-2.5 py-1 text-xs tracking-wide',
                  resolvingVendor && 'opacity-60',
                  CHIP
                )}>
                {vendorName}
              </p>
            )}

            {Number.isFinite(price) && (
              <Badge
                className="absolute top-3 right-3 shadow-2xs"
                variant="success">
                {price.toLocaleString('en-US', {
                  currency: 'USD',
                  style: 'currency'
                })}
              </Badge>
            )}

            <div className="absolute inset-x-3 bottom-3 flex flex-col gap-2">
              <div className={cn('rounded-lg px-2.5 py-2', CHIP)}>
                <a
                  className="hover:text-primary pointer-events-auto inline text-sm leading-snug font-medium hover:underline"
                  href={url}
                  rel="noopener noreferrer"
                  target="_blank">
                  {title}
                  <ExternalLink className="ml-1 inline size-3.5 -translate-y-px opacity-50" />
                </a>
                {at > 0 && (
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {revised ? 'updated' : 'added'} {relTime(new Date(at))}
                  </p>
                )}
              </div>

              {/* Row keeps its height with no sizes so every card gets the
                  same breathing room under the title. */}
              <div className="flex min-h-6 flex-wrap gap-1.5">
                {sizes.map(({ label, cartUrl, available }) => {
                  const href = cartUrl ?? undefined
                  const buyable = available && href

                  return (
                    <a
                      aria-disabled={!buyable}
                      className={cn(
                        PILL,
                        buyable
                          ? 'hover:border-primary hover:text-primary pointer-events-auto'
                          : 'text-muted-foreground line-through opacity-60'
                      )}
                      href={buyable ? href : undefined}
                      key={label}
                      rel="noopener noreferrer"
                      target="_blank"
                      // Cart permalink — cross-origin AJAX to a dozen Shopify
                      // stores isn't possible from here.
                      title={
                        buyable
                          ? /\/cart\/|add-to-cart=/i.test(href)
                            ? `Add ${label} to cart`
                            : `View ${label}`
                          : `${label} — sold out`
                      }>
                      {label}
                    </a>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default memo(Item)
