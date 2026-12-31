import { useSyncExternalStore } from 'react'

const never = () => () => {}

/** False on the server and while hydrating, so both render the same thing. */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false
  )
