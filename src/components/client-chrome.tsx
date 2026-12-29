'use client'

import { useSetAtom } from 'jotai'
import dynamic from 'next/dynamic'
import { useEffect } from 'react'
import { cartOpenAtom, isTyping } from '~/lib'

import { FloatingCart } from './floating-cart'

const CommandPalette = dynamic(() => import('./command-palette'), {
  ssr: false
})
const Inspector = dynamic(() => import('./inspector'), { ssr: false })
const CartDrawer = dynamic(() => import('./cart-drawer'), { ssr: false })

export function ClientChrome() {
  const setCartOpen = useSetAtom(cartOpenAtom)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'b' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isTyping()
      ) {
        e.preventDefault()
        setCartOpen(open => !open)
      }
    }

    window.addEventListener('keydown', onKey)

    return () => window.removeEventListener('keydown', onKey)
  }, [setCartOpen])

  return (
    <>
      <FloatingCart />
      <CommandPalette />
      <Inspector />
      <CartDrawer />
    </>
  )
}

export default ClientChrome
