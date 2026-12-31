import { formatMoney, type CompactProduct } from '~/lib'

/** Current price, with the old one struck through when it's on sale. */
export function Price({
  priceCents,
  compareAtCents,
  currency
}: Pick<CompactProduct, 'priceCents' | 'compareAtCents' | 'currency'>) {
  if (priceCents <= 0) return null

  return (
    <span className="text-foreground shrink-0">
      {formatMoney(priceCents, currency)}
      {compareAtCents && (
        <s className="text-muted-foreground ml-1.5">
          {formatMoney(compareAtCents, currency)}
        </s>
      )}
    </span>
  )
}
