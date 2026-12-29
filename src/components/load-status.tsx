'use client'

import { useIsFetching } from '@tanstack/react-query'
import { useAtomValue } from 'jotai'
import { useEffect, useState } from 'react'
import { catalogFetchingAtom, slugsAtom } from '~/lib'
import { cn } from '~/lib/utils'
import { Loader } from './ui/loader'

const MIN_VISIBLE = 350

export function LoadStatus({ className }: { className?: string }) {
  const slugs = useAtomValue(slugsAtom)
  const catalogBusy = useAtomValue(catalogFetchingAtom)
  const fetching = useIsFetching({ queryKey: ['catalog'] })

  const any = Object.values(slugs).some(Boolean)
  const busy = any && (catalogBusy || fetching > 0)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    if (busy) {
      setShown(true)
      return
    }

    const id = setTimeout(() => setShown(false), MIN_VISIBLE)
    return () => clearTimeout(id)
  }, [busy])

  return (
    <span
      aria-live="polite"
      className={cn(
        'grid size-4 shrink-0 place-items-center transition-opacity duration-200',
        shown ? 'opacity-100' : 'opacity-0',
        className
      )}
      role="status">
      <Loader className="text-muted-foreground" />
      <span className="sr-only">{shown ? 'Loading' : 'Idle'}</span>
    </span>
  )
}

export default LoadStatus
