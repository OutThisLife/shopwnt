'use client'

import { useIsFetching } from '@tanstack/react-query'
import { useAtom, useAtomValue } from 'jotai'
import { Plus, Store } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  activeSlugsAtom,
  brandActiveAtom,
  brandSlugsAtom,
  normalizeStoreId,
  storeDisplayLabel,
  storeNamesAtom
} from '~/lib'
import { useAddBrand } from '~/lib/use-add-brand'
import { useHoverOpen } from '~/lib/use-hover-open'
import { cn } from '~/lib/utils'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import {
  DROPDOWN_COLUMN,
  DROPDOWN_PANEL,
  DropdownCheck,
  DropdownColumn,
  DropdownNotice,
  DropdownRow,
  DropdownSearch
} from './ui/dropdown'
import { Loader } from './ui/loader'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

const PER_COLUMN = 4
const MAX_COLUMNS = 3

function BrandOption({ slug }: { slug: string }) {
  const [active, toggle] = useAtom(brandActiveAtom(slug))
  const names = useAtomValue(storeNamesAtom)
  const fetching = useIsFetching({ queryKey: ['catalog', slug] }) > 0
  const name = names[slug] ?? storeDisplayLabel(slug)

  return (
    <DropdownRow active={active} onClick={toggle}>
      <span className="flex-1">{name}</span>
      {active && fetching ? (
        <Loader className="opacity-60" />
      ) : (
        <DropdownCheck active={active} />
      )}
    </DropdownRow>
  )
}

export function BrandFilter({ className }: { className?: string }) {
  const brands = useAtomValue(brandSlugsAtom)
  const names = useAtomValue(storeNamesAtom)
  const activeCount = useAtomValue(activeSlugsAtom).length
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const { addBrand, adding } = useAddBrand()
  const hover = useHoverOpen(open, setOpen)

  const term = query.trim().toLowerCase()
  const shown = term
    ? brands.filter(b => {
        const label = (names[b] ?? storeDisplayLabel(b)).toLowerCase()
        return b.toLowerCase().includes(term) || label.includes(term)
      })
    : brands

  const columns = useMemo(() => {
    const n = Math.min(Math.ceil(shown.length / PER_COLUMN) || 1, MAX_COLUMNS)
    const per = Math.ceil(shown.length / n)

    return Array.from({ length: n }, (_, i) =>
      shown.slice(i * per, (i + 1) * per)
    )
  }, [shown])

  const add = async () => {
    if (await addBrand(query)) {
      setQuery('')
    }
  }

  const target = normalizeStoreId(query)
  const canAdd =
    !!term &&
    !brands.some(
      b =>
        b.toLowerCase() === term || (target && normalizeStoreId(b) === target)
    )

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild {...hover.trigger}>
        <Button className={cn('gap-2', className)} variant="ghost">
          <Store className="size-4 opacity-70" />
          <span>Brands</span>
          {activeCount > 0 && (
            <Badge className="h-5 min-w-5 rounded-full px-1.5" variant="glass">
              {activeCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="center"
        className={cn(DROPDOWN_PANEL, 'max-w-[min(92vw,34rem)]')}
        sideOffset={6}
        {...hover.content}>
        <div className="flex flex-col">
          <DropdownSearch
            icon={Store}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && canAdd) {
                void add()
              }
            }}
            placeholder="Search or paste any store URL…"
            value={query}
          />

          {!shown.length && !canAdd ? (
            <DropdownNotice>No brands found.</DropdownNotice>
          ) : (
            <div className="flex overflow-x-auto">
              {columns.map((col, i) => (
                <DropdownColumn className={DROPDOWN_COLUMN} key={i}>
                  {col.map(slug => (
                    <BrandOption key={slug} slug={slug} />
                  ))}
                </DropdownColumn>
              ))}
            </div>
          )}

          {canAdd && (
            <div className="px-1 pb-1">
              <DropdownRow className="w-full" disabled={adding} onClick={add}>
                {adding ? (
                  <Loader className="opacity-60" />
                ) : (
                  <Plus className="text-muted-foreground size-3.5 shrink-0" />
                )}
                <span className="truncate">Add “{target || query.trim()}”</span>
              </DropdownRow>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export default BrandFilter
