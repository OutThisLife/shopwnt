'use client'

import { useRef, useState, type ReactNode } from 'react'
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchContentRef
} from 'react-zoom-pan-pinch'
import 'react-zoom-pan-pinch/dist/styles.css'
import { cn } from '~/lib/utils'
import { opensTab } from './photo-link'

const CLOSE = 2.5
const FULL = { width: '100%', height: '100%' }

/** Puts a zoomed photo back. False when nothing was zoomed. */
export const unzoom = (root: ParentNode | null): boolean => {
  const el = root?.querySelector<HTMLElement>('[data-zoomed]')
  el?.click()
  return !!el
}

/** Click to zoom in where you clicked, drag to look around, pinch for more. */
export function Zoom({
  children,
  title,
  url
}: {
  /** Gets true once zoomed, to swap in a sharper photo. */
  children: (sharp: boolean) => ReactNode
  title: string
  url: string
}) {
  const view = useRef<ReactZoomPanPinchContentRef>(null)
  const [zoomed, setZoomed] = useState(false)
  const [sharp, setSharp] = useState(false)

  return (
    <TransformWrapper
      doubleClick={{ disabled: true }}
      maxScale={6}
      onTransform={(_, { scale }) => {
        const on = scale > 1.01
        setZoomed(on)
        if (on) setSharp(true)
      }}
      panning={{ disabled: !zoomed }}
      ref={view}
      trackPadPanning={{ disabled: !zoomed }}
      wheel={{ wheelDisabled: true }}>
      <TransformComponent contentStyle={FULL} wrapperStyle={FULL}>
        <a
          aria-label={`Zoom ${zoomed ? 'out of' : 'in on'} ${title}`}
          className={cn(
            'relative block size-full outline-hidden',
            zoomed ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
          )}
          data-zoomed={zoomed || undefined}
          draggable={false}
          href={url}
          onClick={e => {
            if (opensTab(e)) return
            e.preventDefault()

            const ms = matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 0
              : 250
            if (zoomed) {
              void view.current?.resetTransform(ms)
              return
            }

            // From the keyboard there's no pointer, so aim for the middle.
            const box = e.currentTarget.getBoundingClientRect()
            const [x, y] = e.detail
              ? [e.clientX, e.clientY]
              : [box.x + box.width / 2, box.y + box.height / 2]
            void view.current?.zoomToPoint(CLOSE, x, y, ms)
          }}
          rel="noopener noreferrer"
          target="_blank">
          {children(sharp)}
        </a>
      </TransformComponent>
    </TransformWrapper>
  )
}
