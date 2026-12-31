'use client'

import { useSetAtom } from 'jotai'
import dynamic from 'next/dynamic'
import { useEffect } from 'react'
import { isTyping, toggleDockAtom } from '~/lib'
import { useArrowKeys } from '~/lib/use-arrow-keys'
import { watchVisitAtom } from '~/lib/visit'
import { Dock } from './dock'
import { PeekHost } from './peek'

const CommandPalette = dynamic(() => import('./command-palette'), {
  ssr: false
})

export function ClientChrome() {
  const toggleDock = useSetAtom(toggleDockAtom)
  const watchVisit = useSetAtom(watchVisitAtom)

  useArrowKeys()
  useEffect(() => watchVisit(), [watchVisit])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'b' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isTyping() &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        toggleDock('bag')
      }
    }

    window.addEventListener('keydown', onKey)

    return () => window.removeEventListener('keydown', onKey)
  }, [toggleDock])

  return (
    <>
      <Dock />
      <PeekHost />
      <CommandPalette />
    </>
  )
}

export default ClientChrome
