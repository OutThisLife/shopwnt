'use client'

import { useEffect } from 'react'

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
}

/** `data-aside` is a second action on a control. Tab still gets there. */
const CONTROLS =
  'a[href], button:not(:disabled, [data-aside]), input, select'
export const CARDS = '[data-card]'
const TOOLBAR = '[data-slot="toolbar"]'

const middle = (r: DOMRect) => [r.x + r.width / 2, r.y + r.height / 2]

/** The closest control that way, preferring ones in the same row or column. */
const nearest = (
  from: Element,
  all: HTMLElement[],
  [dx, dy]: [number, number]
): HTMLElement | undefined => {
  const a = from.getBoundingClientRect()
  const [ax, ay] = middle(a)
  let best: HTMLElement | undefined
  let bestScore = Infinity

  for (const el of all) {
    const b = el.getBoundingClientRect()
    const [bx, by] = middle(b)
    const along = (bx - ax) * dx + (by - ay) * dy
    if (el === from || along < 2) continue

    const gap = dx
      ? Math.max(b.top - a.bottom, a.top - b.bottom, 0)
      : Math.max(b.left - a.right, a.left - b.right, 0)
    // Sideways stays in the row. Up and down only leave the column when it ends.
    if (dx && gap) continue

    const off = Math.abs(dx ? by - ay : bx - ax)
    const score = along + (gap && 1e4 + gap) + off * 0.3
    if (score < bestScore) [best, bestScore] = [el, score]
  }

  return best
}

const within = (scope: Element, selector: string) =>
  [...scope.querySelectorAll<HTMLElement>(selector)].filter(
    el => el.offsetWidth > 0
  )

const firstInView = (cards: HTMLElement[]) =>
  cards.find(el => {
    const { top, bottom } = el.getBoundingClientRect()
    return bottom > 0 && top >= 0 && top < innerHeight
  }) ?? cards[0]

/**
 * Arrow keys walk whatever is in front: an open menu, the header or bag when
 * focus is in it, otherwise the products. Layouts wrap and differ by screen, so
 * it goes by where things are rather than their order.
 */
export function useArrowKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = STEPS[e.key]
      if (
        !step ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        document.querySelector('dialog[open]')
      )
        return

      const active = document.activeElement as HTMLElement
      const menu = document.querySelector('[data-slot="menu"][data-open]')
      const typing = active.matches('input:not([type="checkbox"]), textarea')
      if (active.matches('select') || (typing && (!menu || step[0]))) return

      const main = document.querySelector('main')
      const scope =
        menu ?? active.closest(`${TOOLBAR}, [role="dialog"]`) ?? main
      if (!scope || !main) return

      const inGrid = scope === main
      const all = within(scope, inGrid ? CARDS : CONTROLS)
      const from = inGrid
        ? active.closest('article')?.querySelector(CARDS)
        : scope.contains(active) && active !== scope && active

      let next = from ? nearest(from, all, step) : firstInView(all)

      if (!next && from && !menu) {
        if (inGrid && step[1] < 0)
          next =
            document.querySelector<HTMLElement>(
              `${TOOLBAR} button:not(:disabled)`
            ) ?? undefined
        else if (scope.matches(TOOLBAR) && step[1] > 0)
          next = firstInView(within(main, CARDS))
      }

      if (!next) return
      e.preventDefault()
      next.focus({ preventScroll: true, focusVisible: true } as FocusOptions)
      ;(next.closest('article') ?? next).scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior:
          e.repeat || matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth'
      })
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
