import { atom } from 'jotai'
import type { CompactProduct, StoreMeta } from './catalog-types'
import { transition } from './view-transition'

export interface Peek {
  product: CompactProduct
  store: StoreMeta
  /** Photo on screen when it was pressed, and the frame it grows out of. */
  photo: number
  from: HTMLElement
}

/** The card's copy of that photo, already in memory. */
export const loadedPhoto = ({ from, photo }: Peek): string | undefined =>
  from.querySelectorAll('img')[photo]?.currentSrc

const NAME = 'peek-photo'

const peekState = atom<Peek | null>(null)

/** The product being looked at up close. Setting it morphs the photo across. */
export const peekAtom = atom(
  get => get(peekState),
  (get, set, next: Peek | null) => {
    const open = get(peekState)
    const from = (next ?? open)?.from
    if (!from) return

    // Flicking to the next product swaps in place.
    if (next && open) return set(peekState, next)

    if (next) from.style.viewTransitionName = NAME

    void transition(document, () => {
      from.style.viewTransitionName = next ? '' : NAME
      set(peekState, next)
    }).then(() => {
      from.style.viewTransitionName = ''
      if (!next)
        from
          .querySelector<HTMLElement>('[data-card]')
          ?.focus({ preventScroll: true })
    })
  }
)
