'use client'

import { useAtomValue, useSetAtom } from 'jotai'
import { memo } from 'react'
import {
  relTime,
  type CompactProduct,
  type SortField,
  type StoreMeta
} from '~/lib'
import { peekAtom } from '~/lib/peek'
import { useHydrated } from '~/lib/use-hydrated'
import { cn } from '~/lib/utils'
import { LEAD_CLASS, type Lead } from '../grid'
import { lastSeenSecAtom } from '~/lib/visit'
import { CARD_META } from './meta'
import { LEAD_SIZES, Photos } from './photos'
import { Price } from './price'
import { Save } from './save'
import { Sizes } from './sizes'

function Item({
  product,
  store,
  sortField,
  priority,
  lead = null
}: {
  product: CompactProduct
  store: StoreMeta
  sortField: SortField
  priority: boolean
  lead?: Lead
}) {
  const peek = useSetAtom(peekAtom)
  const atSec =
    sortField === 'revised' ? product.revisedSec : product.arrivedSec
  const lastSeenSec = useAtomValue(lastSeenSecAtom)
  const hydrated = useHydrated()
  const isNew =
    hydrated && lastSeenSec !== null && product.arrivedSec > lastSeenSec
  const { title, url } = product

  return (
    <article
      className={cn(
        'card-window-scope flex min-w-0 scroll-mt-[calc(var(--header)+8px)] scroll-mb-[16px] flex-col',
        lead && LEAD_CLASS[lead]
      )}>
      <Photos
        className={lead ? 'sm:aspect-auto sm:min-h-0 sm:flex-1' : undefined}
        images={product.images}
        onPress={(photo, from) => peek({ product, store, photo, from })}
        priority={priority}
        sizes={lead ? LEAD_SIZES : undefined}
        title={title}
        url={url}
      />

      <div className={cn('flex flex-col pt-2.5', CARD_META)}>
        <a
          className="line-clamp-2 shrink-0 text-base leading-5 font-semibold hover:underline sm:line-clamp-1"
          href={url}
          rel="noopener noreferrer"
          target="_blank">
          {title}
        </a>

        <p className="text-muted-foreground flex items-baseline gap-2 text-sm leading-6">
          <Price {...product} />
          <span className="min-w-0 flex-1 truncate">{store.name}</span>
          {atSec > 0 && (
            <time
              className={cn('shrink-0', isNew && 'text-primary')}
              suppressHydrationWarning
              title={isNew ? 'New since last time' : undefined}>
              {relTime(new Date(atSec * 1000))}
            </time>
          )}
        </p>

        <div className="flex">
          <div className="min-w-0 flex-1">
            <Sizes product={product} store={store} />
          </div>
          <Save className="-mr-2" product={product} store={store} />
        </div>
      </div>
    </article>
  )
}

export default memo(Item)
