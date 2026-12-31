'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAtomValue, useSetAtom } from 'jotai'
import type { MouseEvent } from 'react'
import {
  addToCartAtom,
  cartQtyByKeyAtom,
  catalogOptions,
  inspectOptions,
  inspectQuery,
  isNamed,
  isScraped,
  oneSize,
  optionKey,
  toCartInput,
  type CartVariantOption,
  type CompactProduct,
  type StoreMeta
} from '~/lib'
import { useHydrated } from '~/lib/use-hydrated'
import { cn } from '~/lib/utils'
import { Loader } from '../ui/loader'

const SIZE =
  'flex h-9 min-w-9 shrink-0 items-center justify-center rounded-md px-2 text-sm transition-[background-color,color,scale] duration-150 hover:transition-none active:scale-97'

const EMPTY = new Map<string, number>()

const sizeTone = (inBag: boolean) =>
  inBag
    ? 'bg-primary/12 text-primary'
    : 'hover:bg-foreground/5 active:bg-foreground/7'

/**
 * Every size a product comes in, each one a press away from the bag. Scraped
 * stores only list sizes on the product page, so their first press reads them.
 */
export function Sizes({
  product,
  store,
  full = false
}: {
  product: CompactProduct
  store: StoreMeta
  /** Up close: every size in view, read from the store right away. */
  full?: boolean
}) {
  const queryClient = useQueryClient()
  const put = useSetAtom(addToCartAtom)
  const stored = useAtomValue(cartQtyByKeyAtom)
  const qtyByKey = useHydrated() ? stored : EMPTY
  const onDemand = isScraped(store.kind) && !product.sizesKnown
  const page = useQuery({
    ...inspectQuery(product.url),
    enabled: full && onDemand
  })

  const options =
    onDemand && page.data
      ? inspectOptions(product, page.data.variants)
      : catalogOptions(product, store)
  const named = !onDemand || page.data ? options.filter(isNamed) : []

  const add = (picked: CartVariantOption, all: CartVariantOption[]) =>
    put(toCartInput(product, store, picked, all))

  if (named.length) {
    const pick = (e: MouseEvent, option: CartVariantOption) => {
      if (e.metaKey || e.ctrlKey) {
        window.open(option.cartUrl, '_blank', 'noopener,noreferrer')
        return
      }
      add(option, named)
    }

    return (
      <div
        className={cn(
          'flex',
          onDemand && 'ripple-in',
          full
            ? 'flex-wrap gap-1.5'
            : 'fade-x no-scrollbar -mx-2 overflow-x-auto overscroll-x-contain'
        )}>
        {named.map(option => {
          const qty = qtyByKey.get(optionKey(product, option)) ?? 0

          return (
            <button
              aria-label={
                option.available
                  ? `Add ${product.title}, ${option.label}${qty ? `, ${qty} in bag` : ''}`
                  : `${option.label}, sold out`
              }
              className={cn(
                SIZE,
                full && 'bg-foreground/5 h-11 min-w-11 px-3 text-base',
                option.available
                  ? sizeTone(qty > 0)
                  : 'text-muted-foreground/60 bg-transparent line-through'
              )}
              disabled={!option.available}
              key={option.id}
              onClick={e => pick(e, option)}
              type="button">
              {option.label}
              {qty > 1 && <span className="ml-1">×{qty}</span>}
            </button>
          )
        })}
      </div>
    )
  }

  const only = options.find(o => o.available)

  if (!product.available || (page.data && options.length > 0 && !only)) {
    return (
      <p className="text-muted-foreground flex h-9 items-center text-sm">
        Sold out
      </p>
    )
  }

  const addOnly = async () => {
    if (!onDemand || page.data) {
      add(only ?? oneSize(product), options)
      return
    }

    const found = await queryClient
      .fetchQuery(inspectQuery(product.url))
      .then(result => inspectOptions(product, result.variants))
      .catch(() => [])
    const buyable = found.filter(o => o.available)

    // More than one size: the row fills in and she picks. An unreadable page
    // still adds, so a flaky store never blocks her.
    if (!found.length) add(oneSize(product), [])
    else if (buyable.length === 1) add(buyable[0], found)
  }

  const prefix = `${optionKey(product, { ...oneSize(product), id: '' })}`
  let qty = 0
  for (const [key, n] of qtyByKey) if (key.startsWith(prefix)) qty += n

  return (
    <button
      aria-label={`Add ${product.title} to bag`}
      className={cn(
        SIZE,
        'self-start',
        full ? 'bg-foreground/5 h-11 px-4 text-base' : '-ml-2',
        sizeTone(qty > 0)
      )}
      disabled={page.isFetching}
      onClick={() => void addOnly()}
      type="button">
      {page.isFetching ? (
        <Loader />
      ) : qty ? (
        `In bag${qty > 1 ? ` ×${qty}` : ''}`
      ) : (
        'Add'
      )}
    </button>
  )
}
