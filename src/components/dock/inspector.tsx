'use client'

import { useQuery } from '@tanstack/react-query'
import { useSetAtom } from 'jotai'
import { useEffect, useRef, useState } from 'react'
import {
  addToCartAtom,
  dockAtom,
  formatMoney,
  inspectQuery,
  normalizeStoreId,
  storeDisplayLabel,
  type StoreKind
} from '~/lib'
import { cn } from '~/lib/utils'
import type { InspectResult, InspectVariant } from '~/pages/api/inspect'
import { Button } from '../ui/button'
import { CopyButton } from '../ui/copy-button'
import { Input } from '../ui/input'
import { Loader } from '../ui/loader'

const kindOf = ({ origin, variants }: InspectResult): StoreKind => {
  if (/o-mighty\.com/i.test(origin)) return 'omighty'
  return variants.some(v => /\/cart\/\d+:\d+/.test(v.cartUrl))
    ? 'shopify'
    : 'universal'
}

const stockLabel = (v: InspectVariant): string => {
  if (!v.available) return 'Sold out'
  if (v.hidden) return 'Hidden, still buyable'
  if (v.availableCount !== null) return `${v.availableCount} left`
  return 'In stock'
}

function Variant({
  variant,
  result
}: {
  variant: InspectVariant
  result: InspectResult
}) {
  const addToCart = useSetAtom(addToCartAtom)
  const setDock = useSetAtom(dockAtom)

  const add = () => {
    const storeId = normalizeStoreId(result.origin) || result.origin

    addToCart({
      storeId,
      storeName: storeDisplayLabel(storeId),
      storeKind: kindOf(result),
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
    setDock({ open: true, pane: 'bag' })
  }

  return (
    <li className="flex min-h-11 items-center gap-2">
      <div
        className={cn(
          'min-w-0 flex-1',
          !variant.available && 'text-muted-foreground'
        )}>
        <p className="truncate text-base">{variant.title}</p>
        <p className="text-muted-foreground text-sm">
          {formatMoney(variant.price, 'USD')}, {stockLabel(variant)}
        </p>
      </div>

      {variant.available && (
        <>
          <CopyButton
            className="size-10 rounded-lg shadow-none"
            label={`Copy cart link for ${variant.title}`}
            text={variant.cartUrl}
          />
          <Button
            className="h-10 rounded-lg px-4 text-base shadow-none"
            onClick={add}
            type="button"
            variant="secondary">
            Add
          </Button>
        </>
      )}
    </li>
  )
}

export function Inspector({ active }: { active: boolean }) {
  const [draft, setDraft] = useState('')
  const [url, setUrl] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { data, error, isFetching, refetch } = useQuery({
    ...inspectQuery(url),
    enabled: !!url,
    retry: false
  })

  useEffect(() => {
    if (active) input.current?.focus()
  }, [active])

  return (
    <>
      <form
        className="flex gap-2 px-5.5 pt-2 pb-4"
        onSubmit={e => {
          e.preventDefault()
          const next = draft.trim()
          if (next === url) void refetch()
          else setUrl(next)
        }}>
        <Input
          aria-label="Product link"
          className="h-11 rounded-lg text-base shadow-none md:text-base"
          onChange={e => setDraft(e.target.value)}
          placeholder="Paste a product link"
          ref={input}
          value={draft}
        />
        <Button
          className="h-11 min-w-20 rounded-lg text-base font-semibold shadow-none"
          disabled={isFetching || !draft.trim()}
          type="submit">
          {isFetching ? <Loader /> : 'Check'}
        </Button>
      </form>

      <div className="min-h-0 overflow-y-auto overscroll-contain px-5.5 pb-5">
        {error ? (
          <p className="text-destructive text-base" role="alert">
            {error.message}
          </p>
        ) : data ? (
          <>
            <h3 className="truncate text-base font-semibold">{data.title}</h3>
            <ul className="mt-2 flex flex-col gap-2.5">
              {data.variants.map(v => (
                <Variant key={v.id} result={data} variant={v} />
              ))}
            </ul>
          </>
        ) : (
          <p className="text-muted-foreground text-base">
            See every size a store has, including ones it hides.
          </p>
        )}
      </div>
    </>
  )
}
