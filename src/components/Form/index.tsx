'use client'

import { useAtomValue } from 'jotai'
import { useLayoutEffect, useRef, useState } from 'react'
import { paletteAtom } from '~/lib'
import { cn } from '~/lib/utils'
import { BrandFilter } from '../brand-filter'
import { CartButton } from '../cart-button'
import { FacetFilter } from '../facet-filter'
import { LoadStatus } from '../load-status'
import { SearchTag } from '../search-tag'
import { SortSelect } from '../sort-select'

const CONTROL = 'h-8 rounded-full border-0 bg-transparent shadow-none'

export default function Toolbar() {
  const palette = useAtomValue(paletteAtom)
  const content = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number>()

  useLayoutEffect(() => {
    const el = content.current
    if (!el) return

    const observer = new ResizeObserver(() => setWidth(el.offsetWidth))
    observer.observe(el)

    return () => observer.disconnect()
  }, [])

  return (
    <header
      className={cn(
        'glass glass-springy fixed top-(--bar-inset) left-1/2 z-40 box-content -translate-x-1/2 rounded-full',
        palette && 'pointer-events-none scale-95 opacity-0'
      )}
      data-slot="toolbar"
      style={{ width }}>
      <div className="flex w-max items-center gap-1 p-1" ref={content}>
        <SearchTag className={CONTROL} />
        <SortSelect className={CONTROL} />
        <FacetFilter className={CONTROL} />
        <BrandFilter className={CONTROL} />
        <CartButton className={CONTROL} />
        <LoadStatus className="mr-1.5 ml-0.5" />
      </div>
    </header>
  )
}
