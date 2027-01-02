'use client'

import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { useAtomValue, useSetAtom } from 'jotai'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import {
  blockHeight,
  blocksOf,
  columnsAt,
  FIRST_PAINT,
  GRID_CLASS,
  GridSkeleton,
  topOf,
  type Block
} from '~/components/grid'
import Item from '~/components/Item'
import { Button } from '~/components/ui/button'
import { urlSyncReadyAtom } from '~/components/url-sync'
import {
  correctedSearchAtom,
  facetCountAtom,
  facetsAtom,
  getSortOption,
  includeEquivalentsAtom,
  includeUnknownSizesAtom,
  liveFacetsAtom,
  mySizeKeysAtom,
  mySizesActiveAtom,
  mySizesAtom,
  searchAtom,
  searchTermsAtom,
  shownSlugsAtom,
  slugsAtom,
  sortAtom,
  type StoreCatalog
} from '~/lib'
import { buildCatalogIndex, queryCatalogIndex } from '~/lib/catalog-index'
import { useStoreCatalogs } from '~/lib/use-catalogs'
import { useHydrated } from '~/lib/use-hydrated'
import { lastSeenSecAtom } from '~/lib/visit'

const NO_FACETS: Record<string, string[]> = {}

function EmptyState({
  title,
  description,
  action
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-muted-foreground mb-3 max-w-sm text-base">
        {description}
      </p>
      {action}
    </div>
  )
}

export function ShopClient({
  initialCatalogs = [],
  initialStoreIds
}: {
  initialCatalogs?: StoreCatalog[]
  initialStoreIds?: string[]
}) {
  const atomSlugs = useAtomValue(shownSlugsAtom)
  // The server can't see the URL's search or saved sizes, so the first paint
  // shows `initialCatalogs` unfiltered, and those settings apply after it.
  const urlReady = useAtomValue(urlSyncReadyAtom)
  const live = useHydrated() && urlReady
  const painted = initialStoreIds ?? initialCatalogs.map(c => c.store.id)
  const slugs = !live && painted.length ? painted : atomSlugs
  const atomSort = useAtomValue(sortAtom)
  const sortId = live ? atomSort : 'newest'
  const atomSearch = useAtomValue(searchTermsAtom)
  const setSearch = useSetAtom(searchAtom)
  const brandCount = Object.keys(useAtomValue(slugsAtom)).length
  const search = live ? atomSearch : ''
  const atomFacets = useAtomValue(facetsAtom)
  const facets = live ? atomFacets : NO_FACETS
  const facetCount = useAtomValue(facetCountAtom)
  const setFacets = useSetAtom(facetsAtom)
  const mySizesOn = useAtomValue(mySizesActiveAtom)
  const mySizesActive = live && mySizesOn
  const setMySizesActive = useSetAtom(mySizesActiveAtom)
  const mySizesProfile = useAtomValue(mySizesAtom)
  const mySizeKeys = useAtomValue(mySizeKeysAtom)
  const includeEquivalents = useAtomValue(includeEquivalentsAtom)
  const includeUnknownSizes = useAtomValue(includeUnknownSizesAtom)
  const setLiveFacets = useSetAtom(liveFacetsAtom)
  const setCorrected = useSetAtom(correctedSearchAtom)

  const lastSeen = useAtomValue(lastSeenSecAtom)
  const lastSeenSec = live ? lastSeen : null

  const sort = getSortOption(sortId)

  const { catalogs, isLoading, allError, refetchAll } = useStoreCatalogs(
    slugs,
    initialCatalogs
  )

  // Sub-3ms typed-array index build
  const index = useMemo(() => buildCatalogIndex(catalogs), [catalogs])

  // Sub-5ms variant-coupled filter + sort + cross-facet recount
  const effectiveEquivalents = mySizesActive
    ? mySizesProfile.includeEquivalents && includeEquivalents
    : includeEquivalents

  const queryResult = useMemo(
    () =>
      queryCatalogIndex(index, {
        sort: sortId,
        search,
        facets,
        mySizesActive,
        mySizeKeys,
        includeEquivalents: effectiveEquivalents,
        includeUnknownSizes,
        lastSeenSec
      }),
    [
      index,
      sortId,
      search,
      facets,
      mySizesActive,
      mySizeKeys,
      effectiveEquivalents,
      includeUnknownSizes,
      lastSeenSec
    ]
  )

  useEffect(() => {
    setLiveFacets(queryResult.facets)
  }, [queryResult.facets, setLiveFacets])

  useEffect(() => {
    setCorrected(queryResult.corrected)
  }, [queryResult.corrected, setCorrected])

  // Measure container width + responsive columns for deterministic row height
  const listRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<{
    mounted: boolean
    cols: number
    width: number
    scrollMargin: number
  }>({
    mounted: false,
    cols: 5,
    width: 1360,
    scrollMargin: 0
  })

  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return

    const update = () => {
      const cols = columnsAt(window.innerWidth)
      const rect = el.getBoundingClientRect()
      const width = rect.width || el.clientWidth
      const scrollMargin = el.offsetTop
      setLayout(prev =>
        prev.mounted &&
        prev.cols === cols &&
        Math.abs(prev.width - width) < 1 &&
        Math.abs(prev.scrollMargin - scrollMargin) < 1
          ? prev
          : { mounted: true, cols, width, scrollMargin }
      )
    }

    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    window.addEventListener('resize', update, { passive: true })

    return () => {
      ro.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [queryResult.totalCount])

  const blocks = useMemo(
    () => blocksOf(queryResult.totalCount, layout.cols),
    [queryResult.totalCount, layout.cols]
  )

  const virtualizer = useWindowVirtualizer({
    count: layout.mounted ? blocks.length : 0,
    estimateSize: i => blockHeight(blocks[i], layout.cols, layout.width),
    overscan: 1,
    scrollMargin: layout.scrollMargin
  })

  const height = topOf(blocks, queryResult.totalCount, layout.cols, layout.width)

  // Heights are computed, so recompute them whenever what they depend on moves.
  useLayoutEffect(() => {
    if (layout.mounted) {
      virtualizer.measure()
    }
  }, [layout.mounted, layout.width, blocks, virtualizer])

  // Products arriving or leaving mid-scroll go around the one she's looking at.
  const drawn = useRef({ index, queryResult, blocks })
  useLayoutEffect(() => {
    const was = drawn.current
    drawn.current = { index, queryResult, blocks }

    const y = window.scrollY - layout.scrollMargin
    if (was.index === index || !layout.mounted || y <= 0) return

    const keyAt = (from: typeof was, pos: number) => {
      const { store, product } = from.index.items[from.queryResult.indices[pos]]
      return `${store.id}-${product.id}`
    }
    const top = (from: Block[], pos: number) =>
      topOf(from, pos, layout.cols, layout.width)

    const now = new Map<string, number>()
    for (let pos = 0; pos < queryResult.totalCount; pos++) {
      now.set(keyAt(drawn.current, pos), pos)
    }

    const first = was.blocks.find(b => top(was.blocks, b.end) > y)?.start
    for (let pos = first ?? Infinity; pos < was.queryResult.totalCount; pos++) {
      const next = now.get(keyAt(was, pos))
      if (next === undefined || top(was.blocks, pos) < y) continue

      window.scrollBy({
        top: top(blocks, next) - top(was.blocks, pos),
        behavior: 'instant'
      })
      return
    }
  }, [index, queryResult, blocks, layout])

  if (!slugs.length) {
    return (
      <EmptyState
        description="Pick some at the top, or paste a shop’s link there to add it."
        title="No brands selected"
      />
    )
  }

  if (allError) {
    return (
      <EmptyState
        action={
          <Button onClick={refetchAll} size="sm" variant="outline">
            Try again
          </Button>
        }
        description="We couldn't reach the store right now. Try again in a moment."
        title="Something went wrong"
      />
    )
  }

  if (isLoading && queryResult.totalCount === 0) {
    return <GridSkeleton />
  }

  if (queryResult.totalCount === 0) {
    const hasFilters = facetCount > 0 || mySizesActive
    const canWiden = !!search && slugs.length < brandCount

    return (
      <EmptyState
        action={
          hasFilters ? (
            <Button
              onClick={() => {
                setFacets({})
                setMySizesActive(false)
              }}
              size="sm"
              variant="outline">
              Clear filters
            </Button>
          ) : (
            canWiden && (
              <Button
                onClick={() => setSearch(`all:${search}`)}
                size="sm"
                variant="outline">
                Search all brands
              </Button>
            )
          )
        }
        description={
          hasFilters
            ? 'Nothing matches every filter you have on. Loosen one to widen the net.'
            : search
              ? canWiden
                ? `Nothing matched “${search}” in the brands you're looking at.`
                : `Nothing matched “${search}”. Try a different term.`
              : 'No products came back for the selected brands.'
        }
        title={
          hasFilters
            ? 'Filtered to nothing'
            : search
              ? 'No matches'
              : 'Nothing here yet'
        }
      />
    )
  }

  // SSR / initial paint before ResizeObserver measures: render the first real cards
  // so LCP images paint directly from the RSC HTML stream with zero layout shift.
  if (!layout.mounted) {
    const initialCount = Math.min(FIRST_PAINT, queryResult.totalCount)
    return (
      <div ref={listRef}>
        <div className={GRID_CLASS}>
          {Array.from({ length: initialCount }, (_, pos) => {
            const idx = queryResult.indices[pos]
            const entry = index.items[idx]
            return (
              <Item
                key={`${entry.store.id}-${entry.product.id}`}
                lead={pos ? null : blocks[0].lead}
                priority={pos < 5}
                product={entry.product}
                sortField={sort.field}
                store={entry.store}
              />
            )
          })}
        </div>
      </div>
    )
  }

  const virtualRows = virtualizer.getVirtualItems()

  return (
    <div aria-busy={isLoading} ref={listRef}>
      <div
        className="relative w-full"
        style={{ height }}>
        {virtualRows.map(vRow => {
          const { start, end, lead } = blocks[vRow.index]

          return (
            <div
              className={GRID_CLASS}
              key={vRow.key}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${vRow.start - virtualizer.options.scrollMargin}px)`
              }}>
              {Array.from({ length: end - start }, (_, i) => {
                const pos = start + i
                const idx = queryResult.indices[pos]
                const entry = index.items[idx]
                return (
                  <Item
                    key={`${entry.store.id}-${entry.product.id}`}
                    lead={i ? null : lead}
                    priority={pos < 5}
                    product={entry.product}
                    sortField={sort.field}
                    store={entry.store}
                  />
                )
              })}
            </div>
          )
        })}
      </div>

      <p className="text-muted-foreground py-10 text-center text-sm">
        {queryResult.totalCount.toLocaleString()}{' '}
        {queryResult.totalCount === 1 ? 'item' : 'items'}
      </p>
    </div>
  )
}

export default ShopClient
