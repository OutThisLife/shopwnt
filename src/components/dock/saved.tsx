'use client'

import { useSetAtom } from 'jotai'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { formatMoney } from '~/lib'
import { peekAtom } from '~/lib/peek'
import { toggleSavedAtom } from '~/lib/saved'
import type { SavedNow } from '~/lib/use-saved'
import { cn } from '~/lib/utils'
import { transition } from '~/lib/view-transition'
import { Price } from '../Item/price'
import { Sizes } from '../Item/sizes'
import { DOCK_ID } from './bag'
import { Thumb, THUMB } from './thumb'

function Row({ item: { dropCents, now, store } }: { item: SavedNow }) {
  const peek = useSetAtom(peekAtom)
  const toggle = useSetAtom(toggleSavedAtom)
  const { currency, images, title } = now

  const remove = () => {
    const panel = document.getElementById(DOCK_ID)
    let undo = () => {}
    void transition(panel, () => {
      undo = toggle(now, store)
    })
    toast(`Removed ${title}`, {
      action: { label: 'Undo', onClick: () => void transition(panel, undo) }
    })
  }

  return (
    <li className="glide flex gap-3.5">
      <button
        aria-label={`Look closer at ${title}`}
        className={cn(THUMB, 'cursor-zoom-in')}
        onClick={e =>
          peek({ product: now, store, photo: 0, from: e.currentTarget })
        }
        type="button">
        <Thumb src={images[0] ?? ''} />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <a
            className="min-w-0 flex-1 truncate text-base leading-6 font-semibold hover:underline"
            href={now.url}
            rel="noopener noreferrer"
            target="_blank">
            {title}
          </a>
          <button
            aria-label={`Remove ${title} from saved`}
            className="text-muted-foreground hover:bg-foreground/5 hover:text-foreground active:bg-foreground/7 -mt-1 -mr-2 grid size-8 shrink-0 place-items-center rounded-md transition-colors duration-150 hover:transition-none"
            onClick={remove}
            type="button">
            <X className="size-4" strokeWidth={1.5} />
          </button>
        </div>

        <p className="text-muted-foreground flex gap-2 text-sm leading-6">
          <Price {...now} />
          {dropCents > 0 ? (
            <span className="text-primary truncate">
              {formatMoney(dropCents, currency)} less than when you saved it
            </span>
          ) : (
            <span className="truncate">{store.name}</span>
          )}
        </p>

        <Sizes product={now} store={store} />
      </div>
    </li>
  )
}

export function SavedList({ items }: { items: SavedNow[] }) {
  if (!items.length) {
    return (
      <p className="text-muted-foreground px-5.5 pt-2 pb-6 text-base">
        Heart the maybes. If one gets cheaper, you&apos;ll see it here.
      </p>
    )
  }

  // Price drops first, then newest.
  const sorted = [...items].sort((a, b) => b.dropCents - a.dropCents)

  return (
    <ul className="glide-list flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-5.5 pt-3 pb-5">
      {sorted.map(item => (
        <Row item={item} key={item.key} />
      ))}
    </ul>
  )
}
