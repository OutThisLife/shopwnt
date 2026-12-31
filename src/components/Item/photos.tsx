'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { isShopifyCdnUrl } from '~/lib'
import { cn } from '~/lib/utils'
import { opensTab } from './photo-link'
import { unzoom, Zoom } from './zoom'

const GRID_SIZES =
  '(max-width: 639px) 50vw, (max-width: 1023px) 33vw, (max-width: 1439px) 25vw, 20vw'
export const LEAD_SIZES =
  '(max-width: 639px) 100vw, (max-width: 1023px) 80vw, (max-width: 1439px) 65vw, 52vw'

export const atWidth = (src: string, width: number) =>
  `${src}${src.includes('?') ? '&' : '?'}width=${width}`

function Picture({
  src,
  title,
  priority,
  sizes
}: {
  src: string
  title: string
  priority: boolean
  sizes: string
}) {
  const shared = {
    alt: title,
    decoding: 'async',
    fetchPriority: priority ? 'high' : undefined,
    loading: priority ? 'eager' : 'lazy',
    sizes
  } as const

  return (
    <div className="card-window absolute inset-0">
      {isShopifyCdnUrl(src) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          {...shared}
          className="absolute inset-0 size-full object-cover"
          src={atWidth(src, 640)}
          srcSet={[240, 360, 480, 640, 800, 1200, 1600, 2400, 3200]
            .map(w => `${atWidth(src, w)} ${w}w`)
            .join(', ')}
        />
      ) : (
        <Image {...shared} className="object-cover" fill src={src} />
      )}
    </div>
  )
}

const TRACK =
  'peer no-scrollbar flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-hidden has-[[data-zoomed]]:overflow-x-hidden'

const ARROW =
  'bg-background/85 pointer-events-auto grid size-8 place-items-center rounded-full transition-[scale] active:scale-97'

/**
 * A native scroll-snap track. Photos past the first mount on hover, focus or
 * touch, into the same track, so the first swipe already works.
 */
export function Photos({
  images,
  title,
  url,
  priority = false,
  sizes = GRID_SIZES,
  start = 0,
  placeholder,
  className,
  onPress
}: {
  images: string[]
  title: string
  /** The store's page for it. */
  url: string
  priority?: boolean
  sizes?: string
  /** Photo to open on. */
  start?: number
  /** Already-loaded photo to hold the frame while the big one arrives. */
  placeholder?: string
  className?: string
  /** Opens the close-up. Without it the photo zooms in place. */
  onPress?: (photo: number, frame: HTMLElement) => void
}) {
  const [engaged, setEngaged] = useState(start > 0)
  const frame = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLElement>(null)
  // Where a smooth scroll is heading, so quick presses add up.
  const heading = useRef<number>(undefined)
  const multi = images.length > 1
  const engage = multi && !engaged ? () => setEngaged(true) : undefined

  const current = () => {
    const el = track.current
    return el ? Math.round(el.scrollLeft / el.clientWidth) : 0
  }

  // Not a layout effect: those run before the dialog around it is showing.
  useEffect(() => {
    const el = track.current
    if (el && start) el.scrollLeft = start * el.clientWidth
  }, [start])

  const settle = () => {
    heading.current = undefined
  }

  const setTrack = (el: HTMLElement | null) => {
    track.current = el
  }

  const step = (by: number) => {
    const el = track.current
    if (!el) return
    unzoom(el)

    const at =
      ((heading.current ?? current()) + by + images.length) % images.length
    heading.current = at
    el.scrollTo({
      left: at * el.clientWidth,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth'
    })
  }

  const slides = (engaged ? images : images.slice(0, 1)).map((src, i) => {
    const picture = (size: string) => (
      <Picture
        priority={priority && i === 0}
        sizes={size}
        src={src}
        title={title}
      />
    )

    return (
      <div
        className="relative size-full shrink-0 snap-center overflow-hidden"
        key={src}>
        {onPress ? (
          picture(sizes)
        ) : (
          <Zoom title={title} url={url}>
            {sharp => picture(sharp ? '2400px' : sizes)}
          </Zoom>
        )}
      </div>
    )
  })

  return (
    <div
      className={cn(
        'group/photos bg-muted squircle-12 relative aspect-3/4 overflow-hidden',
        className
      )}
      onFocusCapture={engage}
      onPointerEnter={engage}
      onTouchStart={engage}
      ref={frame}
      style={
        placeholder
          ? { background: `url(${JSON.stringify(placeholder)}) center / cover` }
          : undefined
      }>
      {/* The link is the track itself, so a swipe on it turns the photos. */}
      {onPress ? (
        <a
          aria-label={`Look closer at ${title}`}
          className={cn(TRACK, 'cursor-zoom-in [&_img]:pointer-events-none')}
          data-card
          data-track
          draggable={false}
          href={url}
          onClick={e => {
            if (opensTab(e) || !frame.current) return
            e.preventDefault()
            onPress(current(), frame.current)
          }}
          onScrollEnd={settle}
          ref={setTrack}
          rel="noopener noreferrer"
          target="_blank">
          {slides}
        </a>
      ) : (
        <div className={TRACK} data-track onScrollEnd={settle} ref={setTrack}>
          {slides}
        </div>
      )}

      <div className="squircle-12 peer-focus-visible:ring-primary pointer-events-none absolute inset-0 ring-1 ring-black/10 ring-inset peer-focus-visible:ring-[3px] dark:ring-white/10" />

      {multi && (
        <div className="pointer-events-none absolute inset-x-2.5 top-1/2 z-10 flex -translate-y-1/2 justify-between opacity-0 transition-opacity duration-150 group-hover/photos:opacity-100 group-has-[[data-zoomed]]/photos:hidden focus-within:opacity-100 pointer-coarse:hidden">
          <button
            aria-label={`Previous photo of ${title}`}
            className={ARROW}
            data-step={-1}
            onClick={() => step(-1)}
            type="button">
            <ChevronLeft className="size-5" strokeWidth={1.5} />
          </button>
          <button
            aria-label={`Next photo of ${title}`}
            className={ARROW}
            data-step={1}
            onClick={() => step(1)}
            type="button">
            <ChevronRight className="size-5" strokeWidth={1.5} />
          </button>
        </div>
      )}
    </div>
  )
}
