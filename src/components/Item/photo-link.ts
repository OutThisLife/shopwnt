import type { MouseEvent } from 'react'

/** Photos link to their store page, so these clicks are left to the browser. */
export const opensTab = (e: MouseEvent): boolean =>
  e.metaKey || e.ctrlKey || e.shiftKey
