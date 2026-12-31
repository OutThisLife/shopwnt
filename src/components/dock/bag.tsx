'use client'

import NumberFlow from '@number-flow/react'
import { useSetAtom } from 'jotai'
import { Minus, Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  buildShopifyCheckoutUrl,
  buildWooCommerceItemUrl,
  changeCartSizeAtom,
  formatMoney,
  formatShoppingListText,
  groupCartItems,
  isNamed,
  removeCartItemsAtom,
  setCartQtyAtom,
  type CartItem,
  type CartStoreGroup
} from '~/lib'
import type { Stock } from '~/lib/use-bag-stock'
import { transition } from '~/lib/view-transition'
import { Button } from '../ui/button'
import { CopyButton } from '../ui/copy-button'
import { Thumb, THUMB } from './thumb'

export const DOCK_ID = 'dock'

type StockByKey = Map<string, Stock | undefined>

/** Unchecked counts as buyable; only a real answer takes an item out. */
export const buyable = (items: CartItem[], stock: StockByKey) =>
  items.filter(i => stock.get(i.key)?.available !== false)

const priceOf = (item: CartItem, stock: StockByKey) =>
  stock.get(item.key)?.priceCents ?? item.priceCents

export const totalOf = (items: CartItem[], stock: StockByKey) =>
  items.reduce((sum, i) => sum + priceOf(i, stock) * i.qty, 0)

/** Rolls its digits when the amount changes. */
export const Money = ({
  cents,
  currency,
  className
}: {
  cents: number
  currency: string
  className?: string
}) => (
  <NumberFlow
    className={className}
    format={{
      style: 'currency',
      currency: currency || 'USD',
      trailingZeroDisplay: 'stripIfInteger'
    }}
    locales="en-US"
    value={cents / 100}
    willChange
  />
)

const useRemove = () => {
  const remove = useSetAtom(removeCartItemsAtom)

  // Scoped to the panel, so rows glide while the page stays usable.
  const glide = (update: () => void) =>
    void transition(document.getElementById(DOCK_ID), update)

  return (items: CartItem[]) => {
    let undo = () => {}
    glide(() => {
      undo = remove(items.map(i => i.key))
    })
    toast(
      items.length === 1
        ? `Removed ${[items[0].title, items[0].sizeLabel].filter(Boolean).join(', ')}`
        : `Removed ${items.length} items`,
      { action: { label: 'Undo', onClick: () => glide(undo) } }
    )
  }
}

const STEP =
  'hover:bg-foreground/5 active:bg-foreground/7 grid size-9 place-items-center rounded-md transition-colors duration-150 hover:transition-none'

function Row({ item, stock }: { item: CartItem; stock: StockByKey }) {
  const setQty = useSetAtom(setCartQtyAtom)
  const changeSize = useSetAtom(changeCartSizeAtom)
  const remove = useRemove()

  const soldOut = stock.get(item.key)?.available === false
  const price = priceOf(item, stock)
  const sizes = item.availableVariants?.filter(isNamed) ?? []

  return (
    <li className="glide flex gap-3.5">
      <a
        className={THUMB}
        href={item.url}
        rel="noopener noreferrer"
        target="_blank">
        <Thumb dim={soldOut} src={item.image} />
      </a>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-baseline justify-between gap-3 text-base">
          <a
            className="truncate font-semibold hover:underline"
            href={item.url}
            rel="noopener noreferrer"
            target="_blank">
            {item.title}
          </a>
          <span className="shrink-0">
            {soldOut ? (
              <span className="text-destructive">Sold out</span>
            ) : (
              <>
                {price !== item.priceCents && (
                  <s className="text-muted-foreground mr-1.5">
                    {formatMoney(item.priceCents * item.qty, item.currency)}
                  </s>
                )}
                {formatMoney(price * item.qty, item.currency)}
              </>
            )}
          </span>
        </div>

        {sizes.length > 1 ? (
          <select
            aria-label={`Size for ${item.title}`}
            className="size-select text-muted-foreground hover:text-foreground -ml-1 h-8 w-fit max-w-full rounded-md bg-transparent text-sm"
            onChange={e => {
              const next = sizes.find(v => v.id === e.target.value)
              if (next) changeSize({ key: item.key, nextVariant: next })
            }}
            // Esc shuts the picker, not the whole bag.
            onKeyDown={e => e.key === 'Escape' && e.stopPropagation()}
            value={item.variantId}>
            {sizes.map(v => (
              <option
                disabled={!v.available && v.id !== item.variantId}
                key={v.id}
                value={v.id}>
                {v.available ? v.label : `${v.label}, sold out`}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-muted-foreground flex h-8 items-center text-sm">
            {isNamed({ label: item.sizeLabel }) ? item.sizeLabel : 'One Size'}
          </p>
        )}

        <div className="mt-auto -ml-2.5 flex items-center">
          <button
            aria-label={item.qty > 1 ? 'One fewer' : `Remove ${item.title}`}
            className={STEP}
            onClick={() =>
              item.qty > 1
                ? setQty({ key: item.key, qty: item.qty - 1 })
                : remove([item])
            }
            type="button">
            <Minus className="size-4" strokeWidth={1.5} />
          </button>
          <span className="min-w-6 text-center text-sm">{item.qty}</span>
          <button
            aria-label="One more"
            className={STEP}
            disabled={soldOut}
            onClick={() => setQty({ key: item.key, qty: item.qty + 1 })}
            type="button">
            <Plus className="size-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </li>
  )
}

const openTabs = (urls: string[]) => {
  const blocked = urls.filter(url => {
    const tab = window.open(url, '_blank')
    if (tab) tab.opener = null
    return !tab
  }).length

  if (blocked) {
    toast.warning(
      `Your browser blocked ${blocked} ${blocked === 1 ? 'tab' : 'tabs'}`,
      {
        description: 'Allow pop-ups for this site, or copy the list instead.'
      }
    )
  }
}

/** Where a store's items go: one prefilled cart, or a tab for each item. */
const handoff = (
  group: CartStoreGroup,
  items: CartItem[]
): { label: string; urls: string[]; copy: string } => {
  const list = formatShoppingListText(group)

  switch (group.storeKind) {
    case 'shopify': {
      const url = buildShopifyCheckoutUrl(group.storeOrigin, items)
      return { label: 'Check out', urls: url ? [url] : [], copy: url ?? list }
    }
    case 'woocommerce':
      return {
        label: 'Add to store cart',
        urls: items.map(i =>
          buildWooCommerceItemUrl(group.storeOrigin, i.variantId, i.qty, i.url)
        ),
        copy: list
      }
    default: {
      const urls = [...new Set(items.map(i => i.url))]
      return {
        label:
          urls.length === 1 ? 'Open at store' : `Open ${urls.length} items`,
        urls,
        copy: list
      }
    }
  }
}

function Store({ group, stock }: { group: CartStoreGroup; stock: StockByKey }) {
  const remove = useRemove()
  const { copy, label, urls } = handoff(group, buyable(group.items, stock))

  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex items-baseline justify-between text-sm">
        <h3 className="text-muted-foreground">{group.storeName}</h3>
        <button
          className="text-muted-foreground hover:text-foreground"
          onClick={() => remove(group.items)}
          type="button">
          Clear
        </button>
      </div>

      <ul className="flex flex-col gap-4">
        {group.items.map(item => (
          <Row item={item} key={item.key} stock={stock} />
        ))}
      </ul>

      <div className="flex gap-2">
        <Button
          className="h-11 flex-1 rounded-lg text-base font-semibold shadow-none"
          disabled={!urls.length}
          onClick={() => openTabs(urls)}>
          {urls.length ? label : 'All sold out'}
        </Button>
        <CopyButton
          className="size-11 rounded-lg shadow-none"
          label={`Copy ${group.storeName} ${group.storeKind === 'shopify' ? 'checkout link' : 'list'}`}
          text={copy}
        />
      </div>
    </section>
  )
}

export function Bag({
  items,
  stock,
  checking,
  total
}: {
  items: CartItem[]
  stock: StockByKey
  checking: boolean
  total: number
}) {
  if (!items.length) {
    return (
      <p className="text-muted-foreground px-5.5 pt-2 pb-6 text-base">
        Press a size on anything you like and it lands here.
      </p>
    )
  }

  const groups = groupCartItems(items)

  return (
    <>
      <div className="glide-list flex min-h-0 flex-col gap-8 overflow-y-auto overscroll-contain px-5.5 pt-3 pb-5">
        {groups.map(group => (
          <Store group={group} key={group.storeId} stock={stock} />
        ))}
      </div>

      <div
        aria-busy={checking}
        className="flex items-baseline justify-between border-t px-5.5 py-4 text-base">
        <span className="text-muted-foreground" role="status">
          {checking ? 'Checking stock' : 'Total before shipping'}
        </span>
        <Money
          className="font-semibold"
          cents={total}
          currency={items[0].currency}
        />
      </div>
    </>
  )
}
