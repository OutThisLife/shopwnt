'use client'

import { useAtomValue, useSetAtom } from 'jotai'
import { Heart } from 'lucide-react'
import { useState } from 'react'
import type { CompactProduct, StoreMeta } from '~/lib'
import { savedKey, savedKeysAtom, toggleSavedAtom } from '~/lib/saved'
import { useHydrated } from '~/lib/use-hydrated'
import { cn } from '~/lib/utils'

export function Save({
  product,
  store,
  className
}: {
  product: CompactProduct
  store: StoreMeta
  className?: string
}) {
  const keys = useAtomValue(savedKeysAtom)
  const saved = useHydrated() && keys.has(savedKey(product))
  const toggle = useSetAtom(toggleSavedAtom)
  // Only a press pops the heart, not scrolling a saved card back into view.
  const [pressed, setPressed] = useState(false)

  return (
    <button
      aria-label={`Save ${product.title}`}
      aria-pressed={saved}
      className={cn(
        'hover:bg-foreground/5 active:bg-foreground/7 grid size-9 shrink-0 place-items-center rounded-md transition-colors duration-150 hover:transition-none',
        saved ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
        className
      )}
      onClick={() => {
        setPressed(true)
        toggle(product, store)
      }}
      type="button">
      <Heart
        className={cn(
          'size-5',
          saved && 'fill-current',
          saved && pressed && 'heart-pop'
        )}
        strokeWidth={1.5}
      />
    </button>
  )
}
