'use client'

import type * as React from 'react'
import { cn } from '~/lib/utils'
import { Loader } from './loader'

/**
 * The shared parts of a toolbar dropdown.
 *
 * Sort, Brands and Filters are one control wearing different data, so the
 * metrics live here rather than being typed out per file and drifting apart.
 * Rows stay plain: what's on is solid pink, and the only other fill is the one
 * highlight that follows the pointer (`row-glide`, after beUI's menus).
 */

export function DropdownRow({
  active,
  chip = false,
  className,
  dim = false,
  ...props
}: React.ComponentProps<'button'> & {
  active?: boolean
  /** Short enough to sit side by side. */
  chip?: boolean
  dim?: boolean
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        'focus-visible:ring-ring flex min-h-[32px] cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-base whitespace-nowrap outline-hidden transition-colors duration-150 hover:transition-none focus-visible:ring-2 focus-visible:ring-inset',
        active
          ? 'bg-primary text-primary-foreground'
          : 'active:bg-foreground/4',
        chip && 'min-w-[36px] justify-center',
        dim && !active && 'opacity-60',
        className
      )}
      data-glide=""
      type="button"
      {...props}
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

/** Trailing count / meta on a row. */
export function DropdownMeta({
  className,
  ...props
}: React.ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'text-muted-foreground in-aria-pressed:text-inherit text-sm tabular-nums',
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
  return (
    <div className={cn('row-glide flex flex-col gap-0.5 p-2', className)} {...props} />
  )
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
