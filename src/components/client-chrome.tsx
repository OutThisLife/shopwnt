'use client'

import { useSetAtom } from 'jotai'
import dynamic from 'next/dynamic'
import { useEffect } from 'react'
import { cartOpenAtom, isTyping } from '~/lib'

import { FloatingDock } from './floating-dock'

const CommandPalette = dynamic(() => import('./command-palette'), {
  ssr: false
})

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
      <FloatingDock />
      <CommandPalette />
    </>
  )
}

export default ClientChrome
