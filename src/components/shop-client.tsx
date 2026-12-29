'use client'

import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { useAtomValue, useSetAtom } from 'jotai'
import { PackageOpen, Store, TriangleAlert } from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import Loading from '~/app/loading'
import { Item } from '~/components'
import { Button } from '~/components/ui/button'
import { urlSyncReadyAtom } from '~/components/url-sync'
import {
  activeSlugsAtom,
  catalogFetchingAtom,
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
  sortAtom,
  type StoreCatalog
} from '~/lib'
import { buildCatalogIndex, queryCatalogIndex } from '~/lib/catalog-index'
import { useStoreCatalogs } from '~/lib/use-catalogs'

const GRID_CLASS =
  'grid grid-cols-1 items-start gap-6 sm:grid-cols-2 lg:grid-cols-3'
const ROW_GAP = 19.2 // Tailwind spacing 0.2rem * 6 = 1.2rem = 19.2px

function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <div className="bg-muted text-muted-foreground grid size-12 place-items-center rounded-full">
        {icon}
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-muted-foreground max-w-sm text-sm">{description}</p>
      {action}
    </div>
  )
}

const getColumnsForViewport = (): number => {
  if (typeof window === 'undefined') return 3
  if (window.innerWidth >= 1024) return 3
  if (window.innerWidth >= 640) return 2
  return 1
}

export function ShopClient({
  initialCatalogs = [],
  initialStoreIds
}: {
  initialCatalogs?: StoreCatalog[]
  initialStoreIds?: string[]
}) {
  const atomSlugs = useAtomValue(activeSlugsAtom)
  const urlReady = useAtomValue(urlSyncReadyAtom)
  // On SSR and first client paint before UrlSync hydrates `?brands=...` into
  // `slugsAtom`, honor `initialStoreIds` so `initialCatalogs` paint immediately.
  const slugs = !urlReady && initialStoreIds?.length ? initialStoreIds : atomSlugs
  const sortId = useAtomValue(sortAtom)
  const search = useAtomValue(searchAtom)
  const facets = useAtomValue(facetsAtom)
  const facetCount = useAtomValue(facetCountAtom)
  const setFacets = useSetAtom(facetsAtom)
  const mySizesActive = useAtomValue(mySizesActiveAtom)
  const setMySizesActive = useSetAtom(mySizesActiveAtom)
  const mySizesProfile = useAtomValue(mySizesAtom)
  const mySizeKeys = useAtomValue(mySizeKeysAtom)
  const includeEquivalents = useAtomValue(includeEquivalentsAtom)
  const includeUnknownSizes = useAtomValue(includeUnknownSizesAtom)
  const setLiveFacets = useSetAtom(liveFacetsAtom)
  const setCatalogFetching = useSetAtom(catalogFetchingAtom)

  const sort = getSortOption(sortId)

  const { catalogs, isLoading, isFetching, allError, refetchAll } =
    useStoreCatalogs(slugs, initialCatalogs)

  // Sync fetching indicator to toolbar LoadStatus
  useEffect(() => {
    setCatalogFetching(isFetching)
  }, [isFetching, setCatalogFetching])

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
        includeUnknownSizes
      }),
    [
      index,
      sortId,
      search,
      facets,
      mySizesActive,
      mySizeKeys,
      effectiveEquivalents,
      includeUnknownSizes
    ]
  )

  useEffect(() => {
    setLiveFacets(queryResult.facets)
  }, [queryResult.facets, setLiveFacets])

  // Measure container width + responsive columns for deterministic row height
  const listRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<{
    mounted: boolean
    cols: number
    width: number
    scrollMargin: number
  }>({
    mounted: false,
    cols: 3,
    width: 976,
    scrollMargin: 0
  })

  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return

    const update = () => {
      const cols = getColumnsForViewport()
      const rect = el.getBoundingClientRect()
      const width = rect.width || el.clientWidth || 976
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

  const rowCount = Math.ceil(queryResult.totalCount / layout.cols)
  const cardWidth =
    (layout.width - (layout.cols - 1) * ROW_GAP) / layout.cols
  // Card is an exact aspect-3/4 photo frame (+ 2px border) + row gap
  const rowHeight = Math.round((cardWidth * 4) / 3) + 2 + ROW_GAP

  const virtualizer = useWindowVirtualizer({
    count: layout.mounted ? rowCount : 0,
    estimateSize: () => rowHeight,
    overscan: 3,
    scrollMargin: layout.scrollMargin
  })

  // Keep virtualizer row heights synced whenever viewport width or cols change.
  useEffect(() => {
    if (layout.mounted) {
      virtualizer.measure()
    }
  }, [layout.mounted, rowHeight, virtualizer])

  if (!slugs.length) {
    return (
      <EmptyState
        description="Pick a brand from the Brands menu to start tracking new arrivals."
        icon={<Store className="size-6" />}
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
        icon={<TriangleAlert className="size-6" />}
        title="Something went wrong"
      />
    )
  }

  if (isLoading && index.items.length === 0) {
    return (
      <div className={GRID_CLASS}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Loading index={i} key={i} />
        ))}
      </div>
    )
  }

  if (queryResult.totalCount === 0) {
    const hasFilters = facetCount > 0 || mySizesActive

    return (
      <EmptyState
        action={
          hasFilters && (
            <Button
              onClick={() => {
                setFacets({})
                setMySizesActive(false)
              }}
              size="sm"
              variant="outline">
              Clear filters
            </Button>
          )
        }
        description={
          hasFilters
            ? 'Nothing matches every filter you have on. Loosen one to widen the net.'
            : search
              ? `Nothing matched “${search}”. Try a different term.`
              : 'No products came back for the selected brands.'
        }
        icon={<PackageOpen className="size-6" />}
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

  // SSR / initial paint before ResizeObserver measures: render first 9 real cards
  // so LCP images paint directly from the RSC HTML stream with zero layout shift.
  if (!layout.mounted) {
    const initialCount = Math.min(9, queryResult.totalCount)
    return (
      <div ref={listRef}>
        <div className={GRID_CLASS}>
          {Array.from({ length: initialCount }, (_, pos) => {
            const idx = queryResult.indices[pos]
            const entry = index.items[idx]
            return (
              <Item
                key={`${entry.store.id}-${entry.product.id}`}
                priority={pos < 3}
                product={entry.product}
                sortField={sort.field}
                storeKind={entry.store.kind}
                storeName={entry.store.name}
                storeOrigin={entry.store.origin}
              />
            )
          })}
        </div>
      </div>
    )
  }

  const virtualRows = virtualizer.getVirtualItems()

  return (
    <div ref={listRef}>
      <div
        className="relative w-full"
        style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualRows.map(vRow => {
          const startPos = vRow.index * layout.cols
          const endPos = Math.min(
            startPos + layout.cols,
            queryResult.totalCount
          )

          return (
            <div
              className="grid gap-6"
              key={vRow.key}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${vRow.start - virtualizer.options.scrollMargin}px)`,
                gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`
              }}>
              {Array.from({ length: endPos - startPos }, (_, col) => {
                const pos = startPos + col
                const idx = queryResult.indices[pos]
                const entry = index.items[idx]
                return (
                  <Item
                    key={`${entry.store.id}-${entry.product.id}`}
                    priority={pos < 3}
                    product={entry.product}
                    sortField={sort.field}
                    storeKind={entry.store.kind}
                    storeName={entry.store.name}
                    storeOrigin={entry.store.origin}
                  />
                )
              })}
            </div>
          )
        })}
      </div>

      {!isFetching && (
        <p className="text-muted-foreground py-10 text-center text-sm tabular-nums">
          {queryResult.totalCount.toLocaleString()}{' '}
          {queryResult.totalCount === 1 ? 'item' : 'items'}
        </p>
      )}
    </div>
  )
}

export default ShopClient
