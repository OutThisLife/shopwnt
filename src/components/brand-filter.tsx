'use client'

import { useAtom, useAtomValue } from 'jotai'
import { Plus, Store } from 'lucide-react'
import { useState } from 'react'
import {
  brandActiveAtom,
  brandSlugsAtom,
  normalizeStoreId,
  storeDisplayLabel,
  storeNamesAtom
} from '~/lib'
import { useAddBrand } from '~/lib/use-add-brand'
import { useBrandLoading } from '~/lib/use-catalogs'
import { useHoverOpen } from '~/lib/use-hover-open'
import { cn } from '~/lib/utils'
import { Button } from './ui/button'
import {
  DROPDOWN_PANEL,
  DropdownCheck,
  DropdownNotice,
  DropdownRow,
  DropdownSearch
} from './ui/dropdown'
import { Loader } from './ui/loader'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

function BrandOption({ slug }: { slug: string }) {
  const [active, toggle] = useAtom(brandActiveAtom(slug))
  const names = useAtomValue(storeNamesAtom)
  const fetching = useBrandLoading(slug)
  const name = names[slug] ?? storeDisplayLabel(slug)

  return (
    <DropdownRow active={active} onClick={toggle}>
      <span className="min-w-0 flex-1 truncate">{name}</span>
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
        <Button
          aria-label="Add a brand"
          className={cn('size-[32px] p-0', className)}
          variant="ghost">
          <Plus className="size-4 opacity-70" />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="center"
        className={cn(DROPDOWN_PANEL, 'w-[min(40rem,calc(100vw-24px))]')}
        sideOffset={6}
        {...hover.content}>
        <div className="flex flex-col gap-1 p-2">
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
            <div className="grid grid-cols-2 sm:grid-cols-3">
              {shown.map(slug => (
                <BrandOption key={slug} slug={slug} />
              ))}
            </div>
          )}

          {canAdd && (
            <div>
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
