import { flushSync } from 'react-dom'

/** Element scopes are newer than the document's, and either can be missing. */
interface Scope {
  startViewTransition?: (update: () => void) => {
    ready: Promise<void>
    finished: Promise<void>
  }
}

/**
 * Animates whatever `update` changes inside `scope`. Without support, or with
 * reduced motion, it just updates.
 */
export const transition = (
  scope: Document | Element | null,
  update: () => void
): Promise<void> => {
  const target = scope as Scope | null

  if (
    !target?.startViewTransition ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    update()
    return Promise.resolve()
  }

  const run = target.startViewTransition(() => flushSync(update))
  // A newer transition skips this one, which is fine: the update still lands.
  run.ready.catch(() => {})
  return run.finished.catch(() => {})
}
