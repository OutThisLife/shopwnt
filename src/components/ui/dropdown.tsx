'use client'

import { Check } from 'lucide-react'
import type * as React from 'react'
import { cn } from '~/lib/utils'
import { Loader } from './loader'

/**
 * The shared parts of a toolbar dropdown.
 *
 * Sort, Brands and Filters are one control wearing different data, so the
 * metrics live here rather than being typed out per file and drifting apart.
 * Selection is a row's own fill — no tick — which keeps the right edge free
 * for a count or a spinner.
 */

/** Panel surface. Callers add their own max-width. */
export const DROPDOWN_PANEL =
  'rounded-[15px] max-h-[calc(100dvh-var(--header)-16px)] w-auto overflow-y-auto overscroll-contain border-0 bg-popover p-0 shadow-[0_8px_40px_rgb(0_0_0/0.14),0_1px_4px_rgb(0_0_0/0.06)] dark:ring-1 dark:ring-white/10'

export function DropdownRow({
  active,
  className,
  dim = false,
  ...props
}: React.ComponentProps<'button'> & { active?: boolean; dim?: boolean }) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        'focus-visible:ring-ring flex min-h-[32px] cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-base whitespace-nowrap outline-hidden transition-colors duration-150 hover:transition-none focus-visible:ring-2 focus-visible:ring-inset',
        active
          ? 'bg-primary/10 text-primary'
          : 'hover:bg-foreground/4 active:bg-foreground/7',
        dim && !active && 'text-muted-foreground/60',
        className
      )}
      type="button"
      {...props}
    />
  )
}

/** A row's tick, holding its column whether or not the row is on. */
export function DropdownCheck({ active }: { active?: boolean }) {
  return (
    <Check
      className={cn(
        'text-primary size-3.5 shrink-0 transition-opacity',
        active ? 'opacity-100' : 'opacity-0'
      )}
    />
  )
}

/** The muted caption that titles a column of rows. */
export function DropdownHeading({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn('px-2.5 pb-1.5 text-base font-semibold', className)}
      {...props}
    />
  )
}

/** Trailing count / meta on a row, muted against the row's own state. */
export function DropdownMeta({
  active = false,
  className,
  ...props
}: React.ComponentProps<'span'> & { active?: boolean }) {
  return (
    <span
      className={cn(
        'text-sm',
        active ? 'text-primary/70' : 'text-muted-foreground',
        className
      )}
      {...props}
    />
  )
}

/** Filter-as-you-type header. The icon names what the box searches. */
export function DropdownSearch({
  icon: Icon,
  ...props
}: React.ComponentProps<'input'> & { icon: React.ElementType }) {
  return (
    <div className="flex h-[40px] items-center gap-2 px-2.5">
      <Icon className="size-4 shrink-0 opacity-50" />
      <input
        className="placeholder:text-muted-foreground h-full w-full bg-transparent text-base outline-hidden"
        {...props}
      />
    </div>
  )
}

/** One column of rows. */
export function DropdownColumn({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col p-2', className)} {...props} />
}

/** Stands in for the columns while loading, or when there's nothing to show. */
export function DropdownNotice({
  busy = false,
  children
}: {
  busy?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'text-muted-foreground px-2.5 py-6 text-sm',
        busy ? 'flex items-center gap-2' : 'text-center'
      )}>
      {busy && <Loader className="opacity-60" />}
      {children}
    </div>
  )
}
