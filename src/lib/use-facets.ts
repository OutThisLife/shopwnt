'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useAtomValue, useSetAtom } from 'jotai'
import { useEffect } from 'react'
import {
  activeSlugsAtom,
  facetSelectionAtom,
  pruneFacetsAtom,
  searchAtom
} from './atoms'
import { gql, gqlFetch } from './util'

export interface FacetValue {
  value: string
  count: number
}

export interface Facet {
  key: string
  label: string
  values: FacetValue[]
}

const QUERY = gql`
  query GetFacets($slugs: [ID!]!, $q: String, $facets: [FacetSelection!]) {
    facets(where: { handle_IN: $slugs, q: $q, facets: $facets }) {
      key
      label
      values {
        value
        count
      }
    }
  }
`

/**
 * The filter groups the selected brands actually support. Both the groups and
 * their counts come from the live catalogs, so this is empty until at least one
 * brand is on and it reshapes whenever the selection changes.
 */
export function useFacets() {
  const slugs = useAtomValue(activeSlugsAtom)
  const q = useAtomValue(searchAtom)
  const selection = useAtomValue(facetSelectionAtom)
  const prune = useSetAtom(pruneFacetsAtom)

  const { data, isPending, isPlaceholderData } = useQuery<Facet[]>({
    enabled: slugs.length > 0,
    queryKey: ['facets', { slugs, q, selection }],
    // Every selection re-keys this query. Holding the previous response keeps
    // the pinned menu's counts up instead of flashing every value to zero
    // while the recount is in flight.
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      gqlFetch<{ facets: Facet[] }>(
        QUERY,
        {
          slugs,
          q,
          facets: selection
        },
        signal
      ).then(r => r.facets ?? [])
  })

  // Counts are computed with each group's own selection lifted, so a value you
  // picked still appears here as long as its brand is on. Anything missing from
  // this response genuinely no longer exists, and holding it would filter the
  // grid to nothing with no visible cause.
  useEffect(() => {
    if (data && !isPlaceholderData) {
      prune(
        Object.fromEntries(data.map(f => [f.key, f.values.map(v => v.value)]))
      )
    }
  }, [data, isPlaceholderData, prune])

  return {
    facets: data ?? [],
    isPlaceholderData,
    loading: isPending && slugs.length > 0
  }
}
