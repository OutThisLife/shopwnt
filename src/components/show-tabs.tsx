'use client'

import { useAtom, useAtomValue } from 'jotai'
import type * as React from 'react'
import { facetValueAtom, liveFacetsAtom } from '~/lib'
import { useHydrated } from '~/lib/use-hydrated'

function Tab({
  children,
  ...props
}: Omit<React.ComponentProps<'button'>, 'children'> & {
  children: string
}) {
  return (
    <button
      className="group/tab text-muted-foreground hover:text-foreground aria-pressed:text-foreground focus-visible:ring-ring relative grid h-[32px] shrink-0 cursor-pointer place-items-center rounded-md px-[6px] text-base whitespace-nowrap outline-hidden transition-colors duration-150 hover:transition-none focus-visible:ring-2 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-40 aria-pressed:font-semibold"
      type="button"
      {...props}>
      <span className="[grid-area:1/1]">{children}</span>
      {/* Holds the bold width, so switching on moves nothing. */}
      <span aria-hidden className="invisible font-semibold [grid-area:1/1]">
        {children}
      </span>
      <span
        aria-hidden
        className="absolute inset-x-[6px] bottom-[4px] h-[2px] bg-current opacity-0 group-aria-pressed/tab:opacity-100"
      />
    </button>
  )
}

function Only({
  value,
  children,
  disabled
}: {
  value: string
  children: string
  disabled?: boolean
}) {
  const [on, toggle] = useAtom(facetValueAtom({ key: 'availability', value }))

  return (
    <Tab
      aria-pressed={useHydrated() && on}
      disabled={disabled && !on}
      onClick={() => {
        // A different list, so it starts from the top.
        window.scrollTo({ top: 0 })
        toggle()
      }}>
      {children}
    </Tab>
  )
}

/** What to show from the brands that are on. */
export function ShowTabs() {
  const shows = useAtomValue(liveFacetsAtom).find(
    f => f.key === 'availability'
  )?.values

  return (
    <div className="flex">
      <Only
        disabled={!shows?.some(v => v.value === 'unseen' && v.count > 0)}
        value="unseen">
        New
      </Only>
      <Only value="on_sale">Sale</Only>
    </div>
  )
}
