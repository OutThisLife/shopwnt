import { atom } from 'jotai'
import { atomWithStorage } from 'jotai/utils'

interface Visit {
  /** When the visit before this one ended. */
  lastSeenAt: number | null
  activeAt: number
}

/** Coming back after this long counts as a new visit. */
const GAP_MS = 60 * 60 * 1000

// Read up front: the first touch must see the last visit before replacing it.
const visitAtom = atomWithStorage<Visit | null>(
  'shopwnt:visit:v1',
  null,
  undefined,
  { getOnInit: true }
)

/** Marks her as here now. After a long enough gap, a new visit starts. */
const touchVisitAtom = atom(null, (get, set) => {
  const visit = get(visitAtom)
  const now = Date.now()

  set(visitAtom, {
    lastSeenAt:
      visit && now - visit.activeAt > GAP_MS
        ? visit.activeAt
        : (visit?.lastSeenAt ?? null),
    activeAt: now
  })
})

/** Null on a first visit, when everything is new and nothing should say so. */
export const lastSeenSecAtom = atom(get => {
  const at = get(visitAtom)?.lastSeenAt
  return at ? Math.floor(at / 1000) : null
})

export const watchVisitAtom = atom(null, (_get, set) => {
  const touch = () => set(touchVisitAtom)
  const beat = setInterval(() => {
    if (document.visibilityState === 'visible') touch()
  }, 60_000)

  touch()
  document.addEventListener('visibilitychange', touch)

  return () => {
    clearInterval(beat)
    document.removeEventListener('visibilitychange', touch)
  }
})
