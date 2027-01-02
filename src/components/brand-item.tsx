'use client'

import { useAtom, useAtomValue } from 'jotai'
import { brandActiveAtom, storeDisplayLabel, storeNamesAtom } from '~/lib'
import { useBrandLoading } from '~/lib/use-catalogs'
import { cn } from '~/lib/utils'
import { CommandChoice, CommandItem } from './ui/command'

export function BrandItem({ scope, slug }: { scope: string; slug: string }) {
  const [active, toggle] = useAtom(brandActiveAtom(slug))
  const names = useAtomValue(storeNamesAtom)
  const fetching = useBrandLoading(slug)
  const name = names[slug] ?? storeDisplayLabel(slug)

  return (
    <CommandItem
      className="group/brand"
      data-scope={scope}
      onSelect={toggle}
      value={`${name} ${slug}`}>
      <span className="flex-1">
        <CommandChoice active={active}>
          <span className={cn(active && fetching && 'shimmer')}>{name}</span>
        </CommandChoice>
      </span>

      <span className="text-muted-foreground hidden group-data-[selected=true]/brand:block">
        Tab to search it
      </span>
    </CommandItem>
  )
}

export default BrandItem
