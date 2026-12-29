'use client'

import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { Check, Ruler, Search, SlidersHorizontal, X } from 'lucide-react'
import { memo, useMemo, useState } from 'react'
import {
  activeSlugsAtom,
  catalogFetchingAtom,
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
import { cn } from '~/lib/utils'
import {
  ALPHA_ORDER,
  DRESS_US_ORDER,
  SHOE_US_ORDER,
  WAIST_ORDER
} from '~/server/normalize/sizes'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import {
  DROPDOWN_COLUMN,
  DROPDOWN_PANEL,
  DropdownCheck,
  DropdownColumn,
  DropdownHeading,
  DropdownMeta,
  DropdownNotice,
  DropdownRow,
  DropdownSearch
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
  count
}: {
  facetKey: string
  value: string
  label: string
  count: number
}) {
  const [active, toggle] = useAtom(facetValueAtom({ key: facetKey, value }))

  return (
    <DropdownRow active={active} dim={!count} onClick={toggle}>
      <DropdownCheck active={active} />
      <span className="flex-1">{label}</span>
      <DropdownMeta active={active}>{count}</DropdownMeta>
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
    <div className="flex max-h-80 w-[min(90vw,32rem)] flex-col gap-3 overflow-y-auto overscroll-contain p-3">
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
  const count = useAtomValue(facetCountAtom)
  const facets = useAtomValue(liveFacetsAtom)
  const loading = useAtomValue(catalogFetchingAtom)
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
  const [query, setQuery] = useState('')
  const hover = useHoverOpen(open, setOpen)

  const term = query.trim().toLowerCase()

  const groups = useMemo(
    () =>
      facets
        .map(f => ({
          ...f,
          values: term
            ? f.values.filter(
                v =>
                  v.label.toLowerCase().includes(term) ||
                  f.label.toLowerCase().includes(term)
              )
            : f.values
        }))
        .filter(f => f.values.length > 0),
    [facets, term]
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
    clearFacets({})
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
          {count > 0 && (
            <Badge className="h-5 min-w-5 rounded-full px-1.5" variant="glass">
              {count}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="center"
        className={cn(DROPDOWN_PANEL, 'max-w-[min(94vw,64rem)]')}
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
          <div className="flex flex-col">
            {/* Search + My Sizes bar */}
            <div className="border-border/60 flex items-center justify-between gap-2 border-b pr-2">
              <div className="min-w-0 flex-1">
                <DropdownSearch
                  icon={Search}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search filters…"
                  value={query}
                />
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  aria-pressed={mySizesActive}
                  className={cn(
                    'inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs font-medium transition-colors',
                    mySizesActive
                      ? 'border-primary bg-primary/12 text-primary'
                      : 'border-border/80 hover:bg-accent/60 text-foreground/80'
                  )}
                  onClick={toggleMySizes}
                  type="button">
                  {mySizesActive ? (
                    <Check className="size-3" />
                  ) : (
                    <Ruler className="size-3 opacity-70" />
                  )}
                  <span>My Sizes</span>
                </button>
                <button
                  className="text-muted-foreground hover:text-foreground px-1 text-xs underline-offset-2 hover:underline"
                  onClick={() => setEditingMySizes(true)}
                  type="button">
                  Edit
                </button>
              </div>
            </div>

            {loading && !facets.length ? (
              <DropdownNotice busy>Reading catalogs…</DropdownNotice>
            ) : !groups.length ? (
              <DropdownNotice>
                {facets.length
                  ? 'No filters match your search.'
                  : 'No filters for these brands.'}
              </DropdownNotice>
            ) : (
              <div className="flex overflow-x-auto">
                {groups.map(f => (
                  <div
                    className={DROPDOWN_COLUMN}
                    key={`${f.key}-${f.family ?? f.label}`}>
                    <DropdownHeading>{f.label}</DropdownHeading>
                    <DropdownColumn>
                      {f.values.map(v => (
                        <FacetOption
                          count={v.count}
                          facetKey={f.key}
                          key={v.value}
                          label={v.label}
                          value={v.value}
                        />
                      ))}
                    </DropdownColumn>
                  </div>
                ))}
              </div>
            )}

            {/* Footer toggles + clear */}
            <div className="border-border/60 flex flex-wrap items-center justify-between gap-3 border-t px-2.5 py-1.5">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-1.5">
                  <input
                    checked={includeEquivalents}
                    className="accent-primary"
                    onChange={e => setIncludeEquivalents(e.target.checked)}
                    type="checkbox"
                  />
                  <span>Equivalent sizes</span>
                </label>

                <label className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-1.5">
                  <input
                    checked={includeUnknownSizes}
                    className="accent-primary"
                    onChange={e => setIncludeUnknownSizes(e.target.checked)}
                    type="checkbox"
                  />
                  <span>Include stores w/o sizes</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <DropdownMeta>
                  {count
                    ? `${count} ${count === 1 ? 'filter' : 'filters'}`
                    : 'All items'}
                </DropdownMeta>
                <Button
                  className="h-6 px-2"
                  disabled={!count}
                  onClick={clearAll}
                  size="sm"
                  variant="ghost">
                  <X className="size-3.5" />
                  Clear
                </Button>
              </div>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

export default FacetFilter
