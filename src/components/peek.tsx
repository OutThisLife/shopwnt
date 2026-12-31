'use client'

import { useAtom } from 'jotai'
import { X } from 'lucide-react'
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { isShopifyCdnUrl } from '~/lib'
import { cn } from '~/lib/utils'
import { loadedPhoto, peekAtom, type Peek } from '~/lib/peek'
import { CARDS } from '~/lib/use-arrow-keys'
import { atWidth, Photos } from './Item/photos'
import { unzoom } from './Item/zoom'
import { Price } from './Item/price'
import { Save } from './Item/save'
import { Sizes } from './Item/sizes'
import { Thumb, THUMB } from './dock/thumb'
import { Button } from './ui/button'

function PeekDialog({ peek, onClose }: { peek: Peek; onClose: () => void }) {
  const { photo, product, store } = peek
  const dialog = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const el = dialog.current
    el?.showModal()
    el?.focus()
    return () => el?.close()
  }, [])

  /** Left and right turn the photos, up and down change the product. */
  const onKeyDown = (e: KeyboardEvent) => {
    const across = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    const down = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!across && !down) return
    e.preventDefault()

    if (across) {
      dialog.current
        ?.querySelector<HTMLElement>(`[data-step="${across}"]`)
        ?.click()
      return
    }

    const cards = [...document.querySelectorAll<HTMLElement>(CARDS)]
    const at = cards.findIndex(el => peek.from.contains(el))
    const next = at < 0 ? undefined : cards[at + down!]
    next?.closest('article')?.scrollIntoView({ block: 'nearest' })
    next?.click()
  }

  const show = (i: number) => {
    unzoom(dialog.current)
    const track = dialog.current?.querySelector('[data-track]')
    track?.scrollTo({ left: i * track.clientWidth })
  }

  return (
    <dialog
      aria-labelledby="peek-title"
      className="peek squircle-18 bg-popover text-popover-foreground m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.6rem)] max-w-none overflow-y-auto overscroll-contain outline-hidden sm:w-fit sm:max-w-[calc(100vw-1.6rem)]"
      onCancel={e => {
        e.preventDefault()
        if (!unzoom(e.currentTarget)) onClose()
      }}
      onClick={e => e.target === e.currentTarget && onClose()}
      // Browsers let a second Esc through whatever `onCancel` says.
      onClose={e => !e.currentTarget.open && onClose()}
      onKeyDown={onKeyDown}
      ref={dialog}
      tabIndex={-1}>
      <div className="grid gap-5 p-3.5 sm:grid-cols-[auto_minmax(0,20rem)] sm:gap-6">
        <Photos
          className="peek-photo max-h-[60dvh] w-full sm:max-h-none sm:w-[min(calc((100dvh-4rem)*0.75),calc(100vw-25rem))]"
          images={product.images}
          key={product.id}
          placeholder={loadedPhoto(peek)}
          priority
          sizes="(max-width: 639px) 100vw, 44rem"
          start={photo}
          title={product.title}
          url={product.url}
        />

        <div className="flex min-w-0 flex-col gap-6 px-2 pb-2 sm:px-0 sm:py-2 sm:pr-2">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2
                className="text-lg font-semibold text-balance"
                id="peek-title">
                {product.title}
              </h2>
              <p className="text-muted-foreground mt-1.5 flex flex-wrap gap-x-2 text-base">
                <Price {...product} />
                {store.name}
              </p>
            </div>
            <button
              aria-label="Close"
              className="hover:bg-foreground/5 active:bg-foreground/7 -mt-2.5 -mr-3 grid size-11 shrink-0 place-items-center rounded-lg transition-colors duration-150 hover:transition-none"
              onClick={onClose}
              type="button">
              <X className="size-5" strokeWidth={1.5} />
            </button>
          </div>

          <Sizes full product={product} store={store} />

          <div className="flex items-center gap-1.5">
            <Button
              asChild
              className="h-11 flex-1 rounded-lg text-base font-semibold shadow-none"
              variant="secondary">
              <a href={product.url} rel="noopener noreferrer" target="_blank">
                Open at store
              </a>
            </Button>
            <Save
              className="size-11 rounded-lg"
              product={product}
              store={store}
            />
          </div>

          {product.images.length > 1 && (
            <div className="mt-auto grid grid-cols-4 gap-2 max-sm:hidden">
              {product.images.slice(0, 12).map((src, i) => (
                <button
                  aria-label={`Photo ${i + 1}`}
                  className={cn(THUMB, 'w-full cursor-pointer')}
                  key={src}
                  onClick={() => show(i)}
                  type="button">
                  <Thumb src={isShopifyCdnUrl(src) ? atWidth(src, 160) : src} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </dialog>
  )
}

/** One product up close: big photos, every size, and the way to its store. */
export function PeekHost() {
  const [peek, setPeek] = useAtom(peekAtom)

  return peek && <PeekDialog onClose={() => setPeek(null)} peek={peek} />
}
