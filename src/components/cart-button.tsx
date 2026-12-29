'use client'

import { useAtomValue, useSetAtom } from 'jotai'
import { ShoppingBag } from 'lucide-react'
import { cartCountAtom, cartOpenAtom } from '~/lib'
import { cn } from '~/lib/utils'
import { Badge } from './ui/badge'
import { Button } from './ui/button'

export function CartButton({ className }: { className?: string }) {
  const count = useAtomValue(cartCountAtom)
  const setOpen = useSetAtom(cartOpenAtom)

  return (
    <Button
      aria-label={count > 0 ? `Open bag (${count} items)` : 'Open bag'}
      className={cn('gap-2', className)}
      onClick={() => setOpen(true)}
      title="Bag (b)"
      variant="ghost">
      <ShoppingBag className="size-4 opacity-70" />
      <span className="hidden sm:inline">Bag</span>
      {count > 0 && (
        <Badge className="h-5 min-w-5 rounded-full px-1.5" variant="glass">
          {count}
        </Badge>
      )}
    </Button>
  )
}

export default CartButton
