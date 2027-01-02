'use client'

import { useAtomValue, useSetAtom } from 'jotai'
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { paletteAtom, searchAtom } from '~/lib'
import { cn } from '~/lib/utils'

/**
 * Opens the command palette, and shows the live query once there is one.
 *
 * The palette is the only way to search, so without a visible affordance the
 * feature is a keyboard secret. This is the affordance — and when a search is
 * active it doubles as the indicator that the grid is narrowed.
 */
export function SearchTag({ className }: { className?: string }) {
  const open = useSetAtom(paletteAtom)
  const query = useAtomValue(searchAtom)
  const [mac, setMac] = useState(false)

  // navigator is client-only, so the hint resolves after mount rather than
  // guessing during SSR and hydrating to a mismatch.
  useEffect(() => {
    setMac(/mac/i.test(navigator.platform))
  }, [])

  return (
    <button
      className={cn(
        'lg:bg-foreground/4 hover:bg-foreground/4 lg:hover:bg-foreground/7 focus-visible:ring-ring mr-1 flex cursor-pointer items-center gap-2 rounded-md px-2.5 text-base outline-hidden transition-colors duration-150 hover:transition-none focus-visible:ring-2 lg:w-[220px]',
        className
      )}
      aria-label={query ? `Search: ${query}` : 'Search'}
      onClick={() => open(true)}
      type="button">
      <Search className="size-4 shrink-0 opacity-70" />
      <span
        className={cn(
          'truncate text-left max-lg:max-w-32 lg:flex-1',
          !query && 'text-muted-foreground max-lg:hidden'
        )}>
        {query || 'Search'}
      </span>
      <kbd className="text-muted-foreground pointer-events-none w-[4ch] text-right font-sans text-xs tracking-wide whitespace-nowrap max-lg:hidden">
        {mac ? '⌘K' : 'Ctrl K'}
      </kbd>
    </button>
  )
}

export default SearchTag
