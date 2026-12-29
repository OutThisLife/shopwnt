export const fetcher = async <T extends Record<string, any>>(
  k: string,
  init?: RequestInit
): Promise<T> => (await fetch(k, init)).json() as Promise<T>

export const clean = (s: string) => s.replace(/(\s)/g, '').toLocaleLowerCase()

/** Focus is in a field, so a bare-letter shortcut is just a character. */
export const isTyping = (): boolean => {
  const el = document.activeElement as HTMLElement | null

  return (
    el?.tagName === 'INPUT' ||
    el?.tagName === 'TEXTAREA' ||
    el?.tagName === 'SELECT' ||
    !!el?.isContentEditable
  )
}

export { storeHost } from './store-id'

export const formatMoney = (cents: number, currency = 'USD'): string =>
  (cents / 100).toLocaleString('en-US', {
    currency: currency || 'USD',
    style: 'currency'
  })

export interface Stamped {
  created_at?: Date | string | null
  published_at?: Date | string | null
  updated_at?: Date | string | null
}

const ts = (v: Date | string | null | undefined): number =>
  +new Date(v ?? 0) || 0

const PUBLISH_ECHO = 60_000

export const arrivedAt = (i: Stamped): number =>
  Math.max(ts(i?.published_at), ts(i?.created_at))

export const revisedAt = (i: Stamped): number => {
  const arrived = arrivedAt(i)
  const updated = ts(i?.updated_at)

  return updated - arrived > PUBLISH_ECHO ? updated : arrived
}

export const wasRevised = (i: Stamped): boolean => revisedAt(i) > arrivedAt(i)

const rtf = new Intl.RelativeTimeFormat('en', {
  numeric: 'auto',
  style: 'long'
})

export const relTime = (
  d1: Date | string = new Date(),
  d2 = new Date()
): string => {
  if (typeof d1 === 'string') {
    d1 = new Date(d1)
  }

  const diff = +d1 - +d2

  if (Math.abs(diff) > 24 * 60 * 60 * 1e3) {
    return d1.toLocaleDateString()
  }

  return rtf.format(Math.round(diff / (60 * 60 * 1e3)), 'hour')
}
