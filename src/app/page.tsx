'use client'

import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient
} from '@tanstack/react-query'
import { useAtomValue, useSetAtom } from 'jotai'
import { PackageOpen, Store, TriangleAlert } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import type { Product } from '~/../types'
import { Item } from '~/components'
import { Button } from '~/components/ui/button'
import { Loader } from '~/components/ui/loader'
import {
  activeSlugsAtom,
  brandsReadyAtom,
  facetCountAtom,
  facetSelectionAtom,
  facetsAtom,
  getSortOption,
  gql,
  gqlFetch,
  searchAtom,
  slugsAtom,
  sortAtom
} from '~/lib'
import Loading from './loading'

const VISIBLE_STEP = 24
const PAGE_SIZE = 96

const GRID = 'grid grid-cols-1 items-start gap-6 sm:grid-cols-2 lg:grid-cols-3'

const QUERY = gql`
  query GetProducts(
    $slugs: [ID!]!
    $q: String
    $facets: [FacetSelection!]
    $sort: [ProductSort!]
    $limit: Int
    $offset: Int
  ) {
    products(
      where: { handle_IN: $slugs, q: $q, facets: $facets }
      options: { limit: $limit, offset: $offset, sort: $sort }
    ) {
      id
      created_at
      handle
      price
      published_at
      title
      updated_at
      url
      vendor
      images {
        src
        width
        height
      }
      variants {
        id
        available
        title
        option1
        option2
        option3
        cartUrl
      }
      options {
        name
        values
      }
    }
  }
`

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

export default function Index() {
  const client = useQueryClient()
  const sortId = useAtomValue(sortAtom)
  const brandsReady = useAtomValue(brandsReadyAtom)
  const allSlugs = useAtomValue(slugsAtom)
  const slugs = useAtomValue(activeSlugsAtom)
  const q = useAtomValue(searchAtom)
  const facets = useAtomValue(facetSelectionAtom)
  const facetCount = useAtomValue(facetCountAtom)
  const setFacets = useSetAtom(facetsAtom)
  const sort = getSortOption(sortId)
  const variables = useMemo(
    () => ({ slugs, q, facets, sort: { [sort.field]: sort.dir } }),
    [slugs, q, facets, sort.field, sort.dir]
  )
  const pageOptions = useCallback(
    (offset: number) => ({
      queryKey: ['product-page', variables, offset, PAGE_SIZE],
      retry: false,
      staleTime: 60_000,
      gcTime: 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        gqlFetch<{ products: Product[] }>(
          QUERY,
          {
            ...variables,
            limit: PAGE_SIZE,
            offset
          },
          signal
        ).then(r => r.products ?? [])
    }),
    [variables]
  )

  const {
    data,
    isPending,
    isError,
    isFetchNextPageError,
    isPlaceholderData,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch
  } = useInfiniteQuery({
    enabled: slugs.length > 0,
    queryKey: ['products', variables, PAGE_SIZE],
    initialPageParam: 0,
    // Changing sort, search, or a filter keys a fresh query. Holding the last
    // grid while it loads keeps the page interactive instead of tearing down
    // to skeletons on every toolbar touch.
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam, signal }) => {
      const opts = pageOptions(pageParam)
      const onAbort = () => {
        void client.cancelQueries({ queryKey: opts.queryKey, exact: true })
      }

      signal.addEventListener('abort', onAbort, { once: true })

      return client
        .fetchQuery(opts)
        .finally(() => signal.removeEventListener('abort', onAbort))
    },
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < PAGE_SIZE ? undefined : allPages.length * PAGE_SIZE
  })

  const products = data?.pages.flat() ?? []
  const viewKey = JSON.stringify(variables)
  const [view, setView] = useState({ key: viewKey, limit: VISIBLE_STEP })

  if (!isPlaceholderData && view.key !== viewKey) {
    setView({ key: viewKey, limit: VISIBLE_STEP })
  }

  const hasMore = view.limit < products.length || !!hasNextPage

  // Fetch several screens together and warm the next batch only once the user
  // scrolls within one step of the current buffer, so prefetched data doesn't
  // expire unused before they scroll.
  useEffect(() => {
    if (
      slugs.length &&
      data &&
      hasNextPage &&
      !isPlaceholderData &&
      view.limit >= products.length - VISIBLE_STEP
    ) {
      void client.prefetchQuery(pageOptions(data.pages.length * PAGE_SIZE))
    }
  }, [
    client,
    data,
    hasNextPage,
    isPlaceholderData,
    pageOptions,
    products.length,
    slugs.length,
    view.limit
  ])

  const sentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = sentinelRef.current

    if (!el || !hasMore) {
      return
    }

    const io = new IntersectionObserver(
      entries => {
        // Fast scrolling can queue a leave and re-entry together. The latest
        // entry owns the current position; the first can leave the grid stuck.
        if (
          entries.at(-1)?.isIntersecting &&
          !isFetchingNextPage &&
          !isPlaceholderData
        ) {
          if (view.limit < products.length) {
            setView(current =>
              current.key === viewKey
                ? { ...current, limit: current.limit + VISIBLE_STEP }
                : current
            )
          } else {
            fetchNextPage()
          }
        }
      },
      { rootMargin: '800px 0px' }
    )

    io.observe(el)

    return () => io.disconnect()
  }, [
    hasMore,
    isFetchingNextPage,
    isPlaceholderData,
    fetchNextPage,
    products.length,
    view.limit,
    viewKey
  ])

  if (!brandsReady && Object.keys(allSlugs).length > 0) {
    return (
      <div className={GRID}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Loading index={i} key={i} />
        ))}
      </div>
    )
  }

  if (!slugs.length) {
    return (
      <EmptyState
        description="Pick a brand from the Brands menu to start tracking new arrivals."
        icon={<Store className="size-6" />}
        title="No brands selected"
      />
    )
  }

  if (isError && !products.length) {
    return (
      <EmptyState
        action={
          <Button onClick={() => refetch()} size="sm" variant="outline">
            Try again
          </Button>
        }
        description="We couldn't reach the store right now. Try again in a moment."
        icon={<TriangleAlert className="size-6" />}
        title="Something went wrong"
      />
    )
  }

  if (isPending) {
    return (
      <div className={GRID}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Loading index={i} key={i} />
        ))}
      </div>
    )
  }

  if (!products.length) {
    return (
      <EmptyState
        action={
          facetCount > 0 && (
            <Button onClick={() => setFacets({})} size="sm" variant="outline">
              Clear filters
            </Button>
          )
        }
        description={
          facetCount > 0
            ? 'Nothing matches every filter you have on. Loosen one to widen the net.'
            : q
              ? `Nothing matched “${q}”. Try a different term.`
              : 'No products came back for the selected brands.'
        }
        icon={<PackageOpen className="size-6" />}
        title={
          facetCount > 0
            ? 'Filtered to nothing'
            : q
              ? 'No matches'
              : 'Nothing here yet'
        }
      />
    )
  }

  return (
    <div>
      <div className={GRID}>
        {products.slice(0, view.limit).map((p, index) => (
          <Item
            defer={index >= 6}
            key={`${p.vendor}-${p.id}`}
            {...p}
            priority={index < 2}
            sortField={sort.field}
          />
        ))}
      </div>

      <div aria-hidden className="h-px w-full" ref={sentinelRef} />

      {isFetchingNextPage && (
        <div className="text-muted-foreground flex items-center justify-center gap-2 py-10 text-sm">
          <Loader />
          Loading more…
        </div>
      )}

      {isFetchNextPageError && (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <p className="text-muted-foreground text-sm">
            Couldn't load the next batch.
          </p>
          <Button onClick={() => fetchNextPage()} size="sm" variant="outline">
            Retry
          </Button>
        </div>
      )}

      {!hasMore && !isFetchNextPageError && (
        <p className="text-muted-foreground py-10 text-center text-sm">
          You've reached the end.
        </p>
      )}
    </div>
  )
}
