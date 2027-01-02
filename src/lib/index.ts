import { QueryClient } from '@tanstack/react-query'

export const makeQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: 1,
        staleTime: 60_000
      }
    }
  })

let browserQueryClient: QueryClient | undefined

/** Fresh QueryClient per SSR request; shared singleton in the browser. */
export const getQueryClient = (): QueryClient => {
  if (typeof window === 'undefined') {
    return makeQueryClient()
  }
  return (browserQueryClient ??= makeQueryClient())
}

export * from './atoms'
export * from './bag-options'
export * from './cart-atoms'
export * from './catalog-types'
export * from './inspect'
export * from './search-scope'
export * from './search-sort'
export * from './store-id'
export * from './util'
