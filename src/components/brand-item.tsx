'use client'

import { useIsFetching } from '@tanstack/react-query'
import { useAtom, useAtomValue } from 'jotai'
import { Check } from 'lucide-react'
import { brandActiveAtom, storeDisplayLabel, storeNamesAtom } from '~/lib'
import { cn } from '~/lib/utils'
import { CommandItem } from './ui/command'
import { Loader } from './ui/loader'

export function BrandItem({ slug }: { slug: string }) {
  const [active, toggle] = useAtom(brandActiveAtom(slug))
  const names = useAtomValue(storeNamesAtom)
  const fetching = useIsFetching({ queryKey: ['catalog', slug] }) > 0
  const name = names[slug] ?? storeDisplayLabel(slug)

  return (
    <CommandItem onSelect={toggle} value={`${name} ${slug}`}>
      <span className="flex-1">{name}</span>

      {active && fetching ? (
        <Loader className="opacity-60" />
      ) : (
        <Check
          className={cn(
            'text-primary transition-opacity',
            active ? 'opacity-100' : 'opacity-0'
          )}
        />
      )}
    </CommandItem>
  )
}

export default BrandItem
