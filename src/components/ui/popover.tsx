'use client'

import { Popover } from '@base-ui/react/popover'
import type * as React from 'react'
import { cn } from '~/lib/utils'
import { Button } from './button'

/**
 * The header's one dropdown. Brands, sort and filter all open the same panel,
 * so moving between them slides and resizes it instead of swapping popups.
 */
const menu = Popover.createHandle<React.ComponentType>()

export const closeMenu = () => menu.close()

export function MenuTrigger({
  className,
  panel,
  ...props
}: React.ComponentProps<typeof Button> & { panel: React.ComponentType }) {
  return (
    <Popover.Trigger
      closeDelay={220}
      delay={120}
      handle={menu}
      openOnHover
      payload={panel}
      render={
        <Button className={cn('gap-2', className)} variant="ghost" {...props} />
      }
    />
  )
}

export function Menu() {
  return (
    <Popover.Root handle={menu}>
      {({ payload: Panel }) => (
        <Popover.Portal>
          <Popover.Positioner
            align="start"
            className="menu-positioner z-50"
            collisionPadding={12}
            // Like the header, so scrolling underneath never moves it.
            positionMethod="fixed"
            sideOffset={6}>
            <Popover.Popup className="menu-popup" data-slot="menu">
              <Popover.Viewport className="menu-viewport">
                {Panel && <Panel />}
              </Popover.Viewport>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      )}
    </Popover.Root>
  )
}
