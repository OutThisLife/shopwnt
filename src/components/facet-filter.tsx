'use client'

import { useIsFetching } from '@tanstack/react-query'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { SlidersHorizontal } from 'lucide-react'
import { memo, useMemo, useState } from 'react'
import {
  activeSlugsAtom,
  facetCountAtom,
  facetsAtom,
  facetValueAtom,
  includeEquivalentsAtom,
  includeUnknownSizesAtom,
  liveFacetsAtom,
  mySizeKeysAtom,
  mySizesActiveAtom,
  mySizesAtom,
  type MySizesProfile
} from '~/lib'
import { useHoverOpen } from '~/lib/use-hover-open'
import { useHydrated } from '~/lib/use-hydrated'
import { cn } from '~/lib/utils'
import {
  ALPHA_ORDER,
  DRESS_US_ORDER,
  SHOE_US_ORDER,
  WAIST_ORDER
} from '~/server/normalize/sizes'
import { Button } from './ui/button'
import {
  DROPDOWN_PANEL,
  DropdownHeading,
  DropdownMeta,
  DropdownNotice,
  DropdownRow
} from './ui/dropdown'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

const COMMON_BRA_SIZES = [
  '30A',
  '30B',
  '30C',
  '30D',
  '32A',
  '32B',
  '32C',
  '32D',
  '32DD',
  '34A',
  '34B',
  '34C',
  '34D',
  '34DD',
  '36B',
  '36C',
  '36D',
  '36DD',
  '38C',
  '38D'
]

const FacetOption = memo(function FacetOption({
  facetKey,
  value,
  label,
  count,
  chip
}: {
  facetKey: string
  value: string
  label: string
  count: number
  /** Sizes are short, so they wrap instead of taking a row each. */
  chip: boolean
}) {
  const [active, toggle] = useAtom(facetValueAtom({ key: facetKey, value }))

  return (
    <DropdownRow
      active={active}
      className={cn(chip && 'min-w-[36px] justify-center')}
      dim={!count}
      onClick={toggle}>
      {label}
      {!chip && <DropdownMeta active={active}>{count}</DropdownMeta>}
    </DropdownRow>
  )
})

function MySizesEditor({ onDone }: { onDone: () => void }) {
  const [profile, setProfile] = useAtom(mySizesAtom)

  const toggleVal = (
    field: keyof Pick<MySizesProfile, 'alpha' | 'dress' | 'waist' | 'bra' | 'shoe'>,
    val: string
  ) => {
    setProfile(prev => {
      const list = prev[field]
      return {
        ...prev,
        [field]: list.includes(val)
          ? list.filter(v => v !== val)
          : [...list, val]
      }
    })
  }

  const sections: {
    field: keyof Pick<MySizesProfile, 'alpha' | 'dress' | 'waist' | 'bra' | 'shoe'>
    label: string
    options: readonly string[]
  }[] = [
    { field: 'alpha', label: 'Apparel', options: ALPHA_ORDER },
    { field: 'dress', label: 'Dress (US)', options: DRESS_US_ORDER },
    { field: 'waist', label: 'Waist', options: WAIST_ORDER.slice(0, 14) },
    { field: 'bra', label: 'Bra', options: COMMON_BRA_SIZES },
    { field: 'shoe', label: 'Shoes (US)', options: SHOE_US_ORDER }
  ]

  return (
    <div className="flex flex-col gap-4 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">My Sizes</p>
        <Button
          className="h-6 px-2 text-xs"
          onClick={onDone}
          size="sm"
          variant="ghost">
          Done
        </Button>
      </div>

      {sections.map(sec => (
        <div className="flex flex-col gap-1.5" key={sec.field}>
          <span className="text-muted-foreground text-xs font-medium">
            {sec.label}
          </span>
          <div className="flex flex-wrap gap-1">
            {sec.options.map(opt => {
              const selected = profile[sec.field].includes(opt)
              return (
                <button
                  aria-pressed={selected}
                  className={cn(
                    'h-6 min-w-7 rounded-md border px-2 text-xs font-medium transition-colors',
                    selected
                      ? 'border-primary bg-primary/12 text-primary'
                      : 'border-border/80 hover:bg-accent/60 text-foreground/80'
                  )}
                  key={opt}
                  onClick={() => toggleVal(sec.field, opt)}
                  type="button">
                  {opt}
                </button>
              )
            })}
          </div>
        </div>
      ))}

      <div className="border-border/70 flex flex-wrap items-center gap-3 border-t pt-2.5 text-xs">
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            checked={profile.includeOneSize}
            className="accent-primary"
            onChange={e =>
              setProfile(prev => ({
                ...prev,
                includeOneSize: e.target.checked
              }))
            }
            type="checkbox"
          />
          <span>Include One Size (OS)</span>
        </label>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            checked={profile.includeEquivalents}
            className="accent-primary"
            onChange={e =>
              setProfile(prev => ({
                ...prev,
                includeEquivalents: e.target.checked
              }))
            }
            type="checkbox"
          />
          <span>Include equivalent sizes</span>
        </label>
      </div>
    </div>
  )
}

export function FacetFilter({ className }: { className?: string }) {
  const brands = useAtomValue(activeSlugsAtom)
  const all = useAtomValue(facetCountAtom)
  const picked = useAtomValue(facetsAtom)
  // Saved in the browser, so the server can't know them.
  const count = !useHydrated()
    ? 0
    : all -
    (picked.availability?.filter(v => v !== 'in_stock').length ?? 0)
  const facets = useAtomValue(liveFacetsAtom)
  const loading = useIsFetching({ queryKey: ['catalog'] }) > 0
  const clearFacets = useSetAtom(facetsAtom)
  const [mySizesActive, setMySizesActive] = useAtom(mySizesActiveAtom)
  const mySizeKeys = useAtomValue(mySizeKeysAtom)
  const [includeEquivalents, setIncludeEquivalents] = useAtom(
    includeEquivalentsAtom
  )
  const [includeUnknownSizes, setIncludeUnknownSizes] = useAtom(
    includeUnknownSizesAtom
  )

  const [open, setOpen] = useState(false)
  const [editingMySizes, setEditingMySizes] = useState(false)
  const hover = useHoverOpen(open, setOpen)

  // The header already has sale and new.
  const groups = useMemo(
    () =>
      facets
        .map(f => ({
          ...f,
          values: f.values.filter(
            v => v.value !== 'on_sale' && v.value !== 'unseen'
          )
        }))
        .filter(f => f.values.length > 0),
    [facets]
  )

  if (!brands.length) {
    return null
  }

  const toggleMySizes = () => {
    if (!mySizeKeys.length) {
      setEditingMySizes(true)
      return
    }
    setMySizesActive(prev => !prev)
  }

  const clearAll = () => {
    clearFacets(f => ({
      availability: f.availability?.filter(v => v !== 'in_stock') ?? []
    }))
    setMySizesActive(false)
  }

  return (
    <Popover
      onOpenChange={next => {
        setOpen(next)
        if (!next) setEditingMySizes(false)
      }}
      open={open}>
      <PopoverTrigger asChild {...hover.trigger}>
        <Button className={cn('gap-2', className)} variant="ghost">
          <SlidersHorizontal className="size-4 opacity-70" />
          <span>Filter</span>
          {/* Always there, so the first filter moves nothing. */}
          <span className="text-muted-foreground -ml-1 w-[1ch] text-left">
            {count || ''}
          </span>
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="center"
        className={cn(DROPDOWN_PANEL, 'w-[min(52rem,calc(100vw-24px))]')}
        sideOffset={6}
        {...hover.content}>
        {editingMySizes ? (
          <MySizesEditor
            onDone={() => {
              setEditingMySizes(false)
              if (mySizeKeys.length > 0) setMySizesActive(true)
            }}
          />
        ) : (
          <div className="flex flex-col gap-3 p-2">
            <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
              <DropdownRow active={mySizesActive} onClick={toggleMySizes}>
                My sizes
              </DropdownRow>
              <DropdownRow
                className="text-muted-foreground"
                onClick={() => setEditingMySizes(true)}>
                Edit
              </DropdownRow>
              <DropdownRow
                className="text-muted-foreground ml-auto disabled:invisible"
                disabled={!count}
                onClick={clearAll}>
                Clear filters
              </DropdownRow>
            </div>

            {loading && !facets.length ? (
              <DropdownNotice busy>Reading catalogs…</DropdownNotice>
            ) : (
              <div className="gap-6 [columns:4_9.5rem]">
                {groups.map(f => (
                  <section
                    className="mb-5 break-inside-avoid"
                    key={`${f.key}-${f.family ?? f.label}`}>
                    <DropdownHeading>{f.label}</DropdownHeading>
                    <div
                      className={
                        f.key === 'size' ? 'flex flex-wrap' : 'flex flex-col'
                      }>
                      {f.values.map(v => (
                        <FacetOption
                          chip={f.key === 'size'}
                          count={v.count}
                          facetKey={f.key}
                          key={v.value}
                          label={v.label}
                          value={v.value}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            <div className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-2 px-2.5 pb-1 text-sm">
              <label className="hover:text-foreground flex cursor-pointer items-center gap-2">
                <input
                  checked={includeEquivalents}
                  className="accent-primary"
                  onChange={e => setIncludeEquivalents(e.target.checked)}
                  type="checkbox"
                />
                Match equivalent sizes
              </label>
              <label className="hover:text-foreground flex cursor-pointer items-center gap-2">
                <input
                  checked={includeUnknownSizes}
                  className="accent-primary"
                  onChange={e => setIncludeUnknownSizes(e.target.checked)}
                  type="checkbox"
                />
                Show items with no size listed
              </label>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

export default FacetFilter
