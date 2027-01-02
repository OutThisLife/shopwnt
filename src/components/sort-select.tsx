'use client'

import { useAtom, useAtomValue } from 'jotai'
import { ArrowUpDown, ChevronDown } from 'lucide-react'
import { SORT_OPTIONS, sortAtom } from '~/lib'
import { cn } from '~/lib/utils'
import { DropdownColumn, DropdownRow } from './ui/dropdown'
import { closeMenu, MenuTrigger } from './ui/popover'

function SortPanel() {
  const [sort, setSort] = useAtom(sortAtom)

  return (
    <DropdownColumn className="w-max min-w-[180px]">
      {SORT_OPTIONS.map(o => (
        <DropdownRow
          active={o.value === sort}
          key={o.value}
          onClick={() => {
            setSort(o.value)
            closeMenu()
          }}>
          {o.label}
        </DropdownRow>
      ))}
    </DropdownColumn>
  )
}

export function SortSelect({ className }: { className?: string }) {
  const sort = useAtomValue(sortAtom)

  return (
    <MenuTrigger
      aria-label="Sort products"
      className={className}
      panel={SortPanel}>
      <ArrowUpDown className="size-4 opacity-70 max-sm:hidden" />
      {/* As wide as the longest option, so choosing one moves nothing. */}
      <span className="grid text-left">
        {SORT_OPTIONS.map(o => (
          <span
            aria-hidden={o.value !== sort}
            className={cn('[grid-area:1/1]', o.value !== sort && 'invisible')}
            key={o.value}>
            {o.label}
          </span>
        ))}
      </span>
      <ChevronDown className="size-3.5 opacity-50 max-lg:hidden" />
    </MenuTrigger>
  )
}

export default SortSelect
