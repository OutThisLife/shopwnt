'use client'

import { useQuery } from '@tanstack/react-query'
import { useAtom, useAtomValue, useStore } from 'jotai'
import { ChevronDown, Plus, Search } from 'lucide-react'
import { Fragment, useState } from 'react'
import {
  brandActiveAtom,
  brandOrderAtom,
  isShopifyCdnUrl,
  normalizeStoreId,
  onlyBrandAtom,
  shownSlugsAtom,
  storeDisplayLabel,
  storeNamesAtom
} from '~/lib'
import { useAddBrand } from '~/lib/use-add-brand'
import { coverQuery, useBrandLoading } from '~/lib/use-catalogs'
import { cn } from '~/lib/utils'
import { atWidth } from './Item/photos'
import { DropdownRow, DropdownSearch } from './ui/dropdown'
import { Loader } from './ui/loader'
import { MenuTrigger } from './ui/popover'

/** Names that fit in the header before the rest become a number. */
const NAMED = 3

const nameOf = (names: Record<string, string>, slug: string) =>
  names[slug] ?? storeDisplayLabel(slug)

/** Names brands, and shimmers until their products are in. */
function BrandLabel({
  className,
  slugs,
  ...props
}: React.ComponentProps<'span'> & { slugs: string[] }) {
  const loading = useBrandLoading(...slugs)

  return (
    <span
      aria-busy={loading}
      className={cn(loading && 'shimmer', className)}
      {...props}
    />
  )
}

/** A photo from the shop on a tile that turns solid pink while it's on. */
function BrandTile({ slug }: { slug: string }) {
  const [active, toggle] = useAtom(brandActiveAtom(slug))
  const [{ slug: only, canUndo }, showOnly] = useAtom(onlyBrandAtom)
  const names = useAtomValue(storeNamesAtom)
  const { data: cover } = useQuery(coverQuery(slug))
  const name = nameOf(names, slug)
  const alone = only === slug

  return (
    <div className="group/tile relative">
      <button
        aria-pressed={active}
        className={cn(
          'focus-visible:ring-ring grid w-full cursor-pointer rounded-[9px] p-1 pb-0 text-left text-sm outline-hidden transition-[background-color,color,scale] duration-150 focus-visible:ring-2 focus-visible:ring-offset-1 active:scale-97',
          active
            ? 'bg-primary text-primary-foreground'
            : 'bg-foreground/5 hover:bg-foreground/9 hover:transition-[scale]'
        )}
        onClick={toggle}
        type="button">
        <span className="bg-foreground/5 h-[104px] overflow-hidden rounded-[6px]">
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt=""
              className="size-full object-cover object-[50%_12%]"
              decoding="async"
              src={isShopifyCdnUrl(cover) ? atWidth(cover, 360) : cover}
            />
          )}
        </span>
        <BrandLabel
          className="truncate px-1 pt-[5px] pb-1.5"
          slugs={active ? [slug] : []}>
          {name}
        </BrandLabel>
      </button>

      {(!alone || canUndo) && (
        <button
          data-aside=""
          aria-label={alone ? 'Bring the other brands back' : `Only ${name}`}
          className={cn(
            'sm:bg-background/85 sm:hover:bg-background focus-visible:ring-ring absolute right-2 rounded-[4px] text-sm opacity-0 outline-hidden transition-opacity duration-150 group-hover/tile:opacity-100 group-has-focus-visible/tile:opacity-100 focus-visible:ring-2 max-sm:bottom-1.5 sm:top-2 sm:px-1.5 sm:py-0.5 pointer-coarse:opacity-100',
            active
              ? 'max-sm:text-primary-foreground'
              : 'max-sm:text-muted-foreground'
          )}
          onClick={() => {
            // A different list, so it starts from the top.
            window.scrollTo({ top: 0 })
            showOnly(slug)
          }}
          type="button">
          {alone ? 'Back' : 'Only'}
        </button>
      )}
    </div>
  )
}

/** Every brand at once, and the box that adds another. */
function BrandPanel() {
  const names = useAtomValue(storeNamesAtom)
  const brands = useAtomValue(brandOrderAtom)
  const store = useStore()
  const [query, setQuery] = useState('')
  const { addBrand, adding } = useAddBrand()

  const term = query.trim().toLowerCase()
  const found = brands.filter(b =>
    [b, nameOf(names, b)].some(t => t.toLowerCase().includes(term))
  )
  const target = normalizeStoreId(query)

  const add = async () => {
    if (await addBrand(query)) {
      setQuery('')
    }
  }

  return (
    <div className="row-glide flex w-[min(544px,calc(100vw-24px))] flex-col gap-1 p-2">
      <DropdownSearch
        icon={Search}
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Enter' || !term) return
          if (!found.length) void add()
          else store.set(brandActiveAtom(found[0]))
        }}
        placeholder="Find a brand, or paste a shop’s link to add it"
        value={query}
      />

      {found.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {found.map(slug => (
            <BrandTile key={slug} slug={slug} />
          ))}
        </div>
      ) : (
        <DropdownRow disabled={adding} onClick={add}>
          {adding ? (
            <Loader className="opacity-60" />
          ) : (
            <Plus className="text-muted-foreground size-3.5 shrink-0" />
          )}
          <span className="truncate">Add “{target || query.trim()}”</span>
        </DropdownRow>
      )}
    </div>
  )
}

/** Says which brands she's looking at, and opens every one of them at once. */
export function BrandFilter({ className }: { className?: string }) {
  const names = useAtomValue(storeNamesAtom)
  const brands = useAtomValue(brandOrderAtom)
  const on = useAtomValue(shownSlugsAtom)
  const shown = brands.filter(b => on.includes(normalizeStoreId(b)))

  return (
    <MenuTrigger
      aria-label={`Brands: ${shown.map(b => nameOf(names, b)).join(', ') || 'none'}`}
      className={cn('min-w-0', className)}
      panel={BrandPanel}>
      <span className="truncate max-lg:hidden">
        {shown.slice(0, NAMED).map((slug, i) => (
          <Fragment key={slug}>
            {i > 0 && ', '}
            <BrandLabel slugs={[slug]}>{nameOf(names, slug)}</BrandLabel>
          </Fragment>
        ))}
        {!shown.length && 'Pick brands'}
      </span>
      {shown.length > NAMED && (
        <BrandLabel
          className="text-muted-foreground -ml-1 max-lg:hidden"
          slugs={shown.slice(NAMED)}>
          +{shown.length - NAMED}
        </BrandLabel>
      )}
      <BrandLabel className="lg:hidden" slugs={shown}>
        {shown.length === 1 ? '1 brand' : `${shown.length} brands`}
      </BrandLabel>
      <ChevronDown className="size-3.5 opacity-50 max-lg:hidden" />
    </MenuTrigger>
  )
}

export default BrandFilter
