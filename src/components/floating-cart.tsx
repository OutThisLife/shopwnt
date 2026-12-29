'use client'

import { useAtomValue, useSetAtom } from 'jotai'
import { ExternalLink, ShoppingBag } from 'lucide-react'
import {
  cartCountAtom,
  cartGrandTotalAtom,
  cartGroupsAtom,
  cartItemsAtom,
  cartOpenAtom,
  formatMoney
} from '~/lib'
import { cn } from '~/lib/utils'

/**
 * Persistent floating liquid-glass bag dock pinned bottom-right.
 * Shows live item thumbnails, count, subtotal, and (when a single Shopify store
 * is in the bag) a direct 1-click link straight to that store's prefilled cart page.
 */
export function FloatingCart() {
  const items = useAtomValue(cartItemsAtom)
  const count = useAtomValue(cartCountAtom)
  const total = useAtomValue(cartGrandTotalAtom)
  const groups = useAtomValue(cartGroupsAtom)
  const setOpen = useSetAtom(cartOpenAtom)

  const previews = items
    .map(i => i.image)
    .filter(Boolean)
    .slice(0, 3)

  const singleShopifyCartUrl =
    groups.length === 1 && groups[0].storeKind === 'shopify'
      ? groups[0].shopifyCartPageUrl
      : null

  return (
    <div
      className={cn(
        'glass fixed right-4 bottom-4 z-50 flex items-center rounded-full p-1 transition-transform duration-200 sm:right-6 sm:bottom-6',
        count > 0 ? 'scale-100' : 'opacity-85 hover:opacity-100'
      )}>
      <button
        aria-label={count > 0 ? `Open bag (${count} items)` : 'Open bag'}
        className="hover:bg-foreground/5 flex h-9 items-center gap-2 rounded-full px-3 text-xs font-medium transition-colors"
        onClick={() => setOpen(true)}
        title="Bag (b)"
        type="button">
        {previews.length > 0 ? (
          <span className="flex -space-x-2">
            {previews.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                alt=""
                className="border-background bg-muted size-6 rounded-full border object-cover"
                decoding="async"
                key={`${src}-${i}`}
                loading="lazy"
                src={src}
              />
            ))}
          </span>
        ) : (
          <ShoppingBag className="size-4 opacity-75" />
        )}

        <span className="tabular-nums">
          {count > 0 ? (
            <>
              Bag <span className="opacity-60">·</span> {count}
              {total > 0 && (
                <>
                  {' '}
                  <span className="opacity-60">·</span>{' '}
                  {formatMoney(total, groups[0]?.currency || 'USD')}
                </>
              )}
            </>
          ) : (
            'Bag'
          )}
        </span>
      </button>

      {singleShopifyCartUrl && (
        <a
          aria-label={`Open ${groups[0].storeName} cart`}
          className="border-border/50 hover:bg-primary hover:text-primary-foreground ml-0.5 flex h-9 items-center gap-1 rounded-full border-l px-2.5 text-xs font-medium transition-colors"
          href={singleShopifyCartUrl}
          rel="noopener noreferrer"
          target="_blank"
          title={`Open prefilled cart on ${groups[0].storeName}`}>
          <span className="hidden sm:inline">Go to cart</span>
          <ExternalLink className="size-3.5" />
        </a>
      )}
    </div>
  )
}

export default FloatingCart
