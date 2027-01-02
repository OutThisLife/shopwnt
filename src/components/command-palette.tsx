'use client'

import { useAtom, useAtomValue } from 'jotai'
import { Plus } from 'lucide-react'
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'
import {
  brandOrderAtom,
  brandSlugsAtom,
  correctedSearchAtom,
  isTyping,
  normalizeStoreId,
  paletteAtom,
  parseSearchScope,
  parseSearchSort,
  scopeKey,
  searchAtom,
  SORT_OPTIONS,
  sortAtom,
  type SortId,
  storeDisplayLabel,
  storeNamesAtom
} from '~/lib'
import { useAddBrand } from '~/lib/use-add-brand'
import { useScrollAway } from '~/lib/use-scroll-away'
import { cn } from '~/lib/utils'
import { BrandItem } from './brand-item'
import {
  Command,
  CommandChoice,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from './ui/command'

/** Selects what's typed, so the next key replaces it. False if it already was. */
const selectAll = (input: HTMLInputElement | null) => {
  if (
    !input?.value ||
    (document.activeElement === input &&
      input.selectionEnd! - input.selectionStart! === input.value.length)
  ) {
    return false
  }

  input.focus()
  input.select()
  return true
}

function Palette({
  input,
  onClose
}: {
  input: RefObject<HTMLInputElement | null>
  onClose: () => void
}) {
  const [query, setQuery] = useAtom(searchAtom)
  const all = useAtomValue(brandSlugsAtom)
  const slugs = useAtomValue(brandOrderAtom)
  const names = useAtomValue(storeNamesAtom)
  const [sort, setSort] = useAtom(sortAtom)
  const corrected = useAtomValue(correctedSearchAtom)
  const [value, setValue] = useState(query)
  const { addBrand, adding } = useAddBrand()
  const ref = useRef<HTMLDivElement>(null)

  useScrollAway(ref, onClose)

  useEffect(() => void selectAll(input.current), [input])

  const nameOf = (slug: string) => names[slug] ?? storeDisplayLabel(slug)
  const scope = parseSearchScope(value, all, names).slugs

  const term = value.trim().toLowerCase()
  const brands = slugs.filter(b => {
    const label = nameOf(b).toLowerCase()
    return !scope && (b.toLowerCase().includes(term) || label.includes(term))
  })
  const showAll = !scope && 'all brands'.startsWith(term)
  const asked = parseSearchSort(value)
  const sorts = SORT_OPTIONS.filter(
    o => !term || asked.offers.includes(o.value)
  )
  const target = normalizeStoreId(value)
  const canAdd = !scope && target.includes('.')
  const hasList = sorts.length > 0 || brands.length > 0 || showAll || canAdd

  // Filtering is <3ms in-memory, so a tiny 60ms settle keeps typing fluid.
  useEffect(() => {
    if (canAdd) return

    const id = setTimeout(() => {
      const { sort, rest } = parseSearchSort(value)
      setQuery(rest)
      if (sort) setSort(sort)
    }, 60)
    return () => clearTimeout(id)
  }, [value, canAdd, setQuery, setSort])

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        onClose()
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [onClose])

  const add = async () => {
    if (await addBrand(value)) {
      setValue('')
    }
  }

  const where =
    scope &&
    (scope.length === all.length
      ? `All ${all.length} brands`
      : scope.map(nameOf).join(', '))
  const note = [corrected, where].filter(Boolean).join(' in ')

  const sortBy = (id: SortId) => {
    setSort(id)
    setQuery(asked.rest)
    window.scrollTo({ top: 0 })
    onClose()
  }

  const scopeTo = (key: string) => setValue(`${key}:`)

  return (
    <div className="pointer-events-none fixed inset-x-0 top-(--bar-inset) z-50 flex justify-center px-4">
      <Command
        className="bg-popover animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 pointer-events-auto w-full max-w-lg rounded-[15px] shadow-[0_8px_40px_rgb(0_0_0/0.18)]"
        onKeyDown={e => {
          if (e.key === 'Escape' || (e.key === 'Enter' && !hasList)) {
            onClose()
          }

          if (e.key === 'Tab' && !e.shiftKey) {
            const key = ref.current?.querySelector<HTMLElement>(
              '[data-selected="true"][data-scope]'
            )?.dataset.scope

            if (key) {
              e.preventDefault()
              scopeTo(key)
            }
          }
        }}
        ref={ref}
        shouldFilter={false}>
        <CommandInput
          autoFocus
          className="text-base"
          onValueChange={setValue}
          ref={input}
          placeholder='Search "lace xs cheapest", or paste any store URL…'
          value={value}
          wrapperClassName={cn(
            'h-14 gap-3 px-4 [&>svg]:size-5',
            !hasList && 'after:hidden'
          )}>
          {note && (
            <span className="text-muted-foreground max-w-[45%] shrink-0 truncate text-base">
              {note}
            </span>
          )}
        </CommandInput>

        {hasList && (
          <CommandList>
            {sorts.length > 0 && (
              <CommandGroup heading="Sort">
                {sorts.map(o => (
                  <CommandItem
                    key={o.value}
                    onSelect={() => sortBy(o.value)}
                    value={`sort ${o.value}`}>
                    <CommandChoice active={o.value === sort}>
                      {o.label}
                    </CommandChoice>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {(showAll || brands.length > 0 || canAdd) && (
              <CommandGroup heading="Brands">
                {showAll && (
                  <CommandItem
                    data-scope="all"
                    onSelect={() => scopeTo('all')}
                    value="all brands">
                    <span className="flex-1">Search all brands</span>
                  </CommandItem>
                )}

                {brands.map(b => (
                  <BrandItem key={b} scope={scopeKey(b, names[b])} slug={b} />
                ))}

                {canAdd && (
                  <CommandItem
                    disabled={adding}
                    onSelect={add}
                    value={`add ${target}`}>
                    <Plus className="text-muted-foreground" />
                    <span className="truncate">Add “{target}”</span>
                  </CommandItem>
                )}
              </CommandGroup>
            )}
          </CommandList>
        )}
      </Command>
    </div>
  )
}

export function CommandPalette() {
  const [open, setOpen] = useAtom(paletteAtom)
  const close = useCallback(() => setOpen(false), [setOpen])
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        if (!selectAll(input.current)) setOpen(o => !o)
        return
      }

      if (
        e.key === '/' &&
        !isTyping() &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault()
        setOpen(true)
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])

  return open ? <Palette input={input} onClose={close} /> : null
}

export default CommandPalette
