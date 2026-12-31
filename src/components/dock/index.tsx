'use client'

import NumberFlow from '@number-flow/react'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { Heart, ScanSearch, ShoppingBag, X } from 'lucide-react'
import { useEffect } from 'react'
import {
  cartCountAtom,
  cartItemsAtom,
  dockAtom,
  toggleDockAtom,
  type DockPane
} from '~/lib'
import { useBagStock } from '~/lib/use-bag-stock'
import { useSaved } from '~/lib/use-saved'
import { useHydrated } from '~/lib/use-hydrated'
import { cn } from '~/lib/utils'
import { Bag, buyable, DOCK_ID, Money, totalOf } from './bag'
import { Inspector } from './inspector'
import { SavedList } from './saved'

const PANES: { id: DockPane; label: string }[] = [
  { id: 'bag', label: 'Bag' },
  { id: 'saved', label: 'Saved' },
  { id: 'inspect', label: 'Inspect' }
]

const ICON =
  'hover:bg-foreground/5 active:bg-foreground/7 grid size-10 place-items-center transition-colors duration-150 hover:transition-none'

/** The floating bag and inspector. The page stays usable while it's open. */
export function Dock() {
  const [dock, setDock] = useAtom(dockAtom)
  const toggle = useSetAtom(toggleDockAtom)
  // The bag lives in localStorage, so the server can't know what's in it.
  const hydrated = useHydrated()
  const stored = useAtomValue(cartItemsAtom)
  const storedCount = useAtomValue(cartCountAtom)
  const { stock, checking } = useBagStock(
    stored,
    dock.open && dock.pane === 'bag'
  )

  const allSaved = useSaved(dock.open && dock.pane === 'saved')
  const saved = hydrated ? allSaved : []
  const drops = saved.filter(s => s.dropCents > 0).length

  const items = hydrated ? stored : []
  const count = hydrated ? storedCount : 0
  const total = totalOf(buyable(items, stock), stock)

  useEffect(() => {
    if (!dock.open) return

    const onKey = (e: KeyboardEvent) => {
      // A close-up on top of the dock gets Esc first.
      if (e.key === 'Escape' && !document.querySelector('dialog[open]'))
        setDock(d => ({ ...d, open: false }))
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dock.open, setDock])

  return (
    <>
      <section
        aria-label={PANES.find(({ id }) => id === dock.pane)?.label}
        className="dock-panel bg-popover text-popover-foreground squircle-18 fixed right-4 bottom-[4.75rem] z-50 flex max-h-[min(680px,calc(100dvh-6.5rem))] w-[min(420px,calc(100vw-1.6rem))] flex-col overflow-hidden shadow-[0_4px_18px_rgb(0_0_0/0.08),0_1px_4px_rgb(0_0_0/0.05)] sm:right-6 sm:bottom-[5.5rem] dark:ring-1 dark:ring-white/10"
        hidden={!dock.open}
        id={DOCK_ID}
        role="dialog">
        <header className="flex items-center gap-1 px-3 pt-3">
          {PANES.map(({ id, label }) => (
            <button
              aria-pressed={dock.pane === id}
              className={cn(
                'h-9 rounded-md px-2.5 text-base font-semibold transition-colors duration-150 hover:transition-none',
                dock.pane === id
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              key={id}
              onClick={() => setDock({ open: true, pane: id })}
              type="button">
              {label}
            </button>
          ))}

          <button
            aria-label="Close"
            className={cn(ICON, 'ml-auto rounded-lg')}
            onClick={() => setDock(d => ({ ...d, open: false }))}
            type="button">
            <X className="size-5" strokeWidth={1.5} />
          </button>
        </header>

        <div
          className={cn(
            'min-h-0 flex-col',
            dock.pane === 'bag' ? 'flex' : 'hidden'
          )}>
          <Bag checking={checking} items={items} stock={stock} total={total} />
        </div>
        <div
          className={cn(
            'min-h-0 flex-col',
            dock.pane === 'saved' ? 'flex' : 'hidden'
          )}>
          <SavedList items={saved} />
        </div>
        <div
          className={cn(
            'min-h-0 flex-col',
            dock.pane === 'inspect' ? 'flex' : 'hidden'
          )}>
          <Inspector active={dock.open && dock.pane === 'inspect'} />
        </div>
      </section>

      <div
        className="bg-popover [&>button:hover]:bg-foreground/4 [&>button:active]:bg-foreground/7 fixed right-4 bottom-4 z-50 flex items-center rounded-full p-1 shadow-[0_4px_18px_rgb(0_0_0/0.14),0_1px_4px_rgb(0_0_0/0.06)] sm:right-6 sm:bottom-6 dark:ring-1 dark:ring-white/10"
        data-slot="dock">
        <button
          aria-controls={DOCK_ID}
          aria-expanded={dock.open && dock.pane === 'bag'}
          aria-label={count ? `Bag, ${count} items` : 'Bag'}
          className="flex h-11 items-center gap-2 rounded-full px-3.5 text-base font-semibold"
          onClick={() => toggle('bag')}
          type="button">
          <ShoppingBag className="size-5" strokeWidth={2} />
          <span>
            {count ? (
              <>
                <NumberFlow value={count} /> ·{' '}
                <Money cents={total} currency={items[0].currency} />
              </>
            ) : (
              'Bag'
            )}
          </span>
        </button>

        <button
          aria-controls={DOCK_ID}
          aria-expanded={dock.open && dock.pane === 'saved'}
          aria-label={
            drops
              ? `Saved, ${drops} ${drops === 1 ? 'price drop' : 'price drops'}`
              : 'Saved'
          }
          className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-2.5 text-base font-semibold"
          onClick={() => toggle('saved')}
          title="Saved"
          type="button">
          <Heart
            className={cn('size-5', saved.length > 0 && 'fill-current')}
            strokeWidth={1.5}
          />
          {drops > 0 && (
            <span className="text-primary">
              {drops === 1 ? '1 price drop' : `${drops} price drops`}
            </span>
          )}
        </button>

        <button
          aria-controls={DOCK_ID}
          aria-expanded={dock.open && dock.pane === 'inspect'}
          aria-label="Inspect a product"
          className="grid size-11 place-items-center rounded-full"
          onClick={() => toggle('inspect')}
          title="Check a product’s sizes"
          type="button">
          <ScanSearch className="size-5" strokeWidth={1.5} />
        </button>
      </div>
    </>
  )
}

export default Dock
