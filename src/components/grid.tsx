import { cn } from '~/lib/utils'
import { CARD_META, cardMetaPx } from './Item/meta'
import { ImageLoader } from './ui/loader'
import { Skeleton } from './ui/skeleton'

/** Keep in step with `columnsAt`, which the row virtualizer measures with. */
export const GRID_CLASS =
  'grid grid-cols-2 gap-x-[8px] gap-y-[24px] sm:grid-cols-3 lg:grid-cols-4 min-[90rem]:grid-cols-5 min-[120rem]:grid-cols-6'
const COLUMN_GAP = 8
const ROW_GAP = 24

export const columnsAt = (viewport: number): number =>
  viewport >= 1920
    ? 6
    : viewport >= 1440
      ? 5
      : viewport >= 1024
        ? 4
        : viewport >= 640
          ? 3
          : 2

/** Enough for the first screen at the widest layout, before measuring. */
export const FIRST_PAINT = 11

/** Which side a block's big photo sits on. */
export type Lead = 'left' | 'right' | null

export interface Block {
  start: number
  end: number
  lead: Lead
}

/** Fills two rows (or the full width on a phone), whatever sits beside it. */
export const LEAD_CLASS = {
  left: 'col-span-2 sm:row-span-2',
  right: 'col-span-2 sm:row-span-2 sm:[grid-column:-3/-1] sm:row-start-1'
} as const

const LEADS: Lead[] = ['left', null, 'right', null]

/** Two-row blocks: one led by a big photo, then an even one, and so on. */
export const blocksOf = (total: number, cols: number): Block[] => {
  const blocks: Block[] = []

  for (let start = 0; start < total;) {
    const lead = LEADS[blocks.length % LEADS.length]
    const led = cols * 2 - 3
    const fits = lead && total - start >= led
    const end = Math.min(start + (fits ? led : cols * 2), total)

    blocks.push({ start, end, lead: fits ? lead : null })
    start = end
  }

  return blocks
}

/** A block's height with the gap under it, from the grid's own width. */
export const blockHeight = (
  { start, end, lead }: Block,
  cols: number,
  width: number
): number => {
  const card = (width - (cols - 1) * COLUMN_GAP) / cols
  const meta = cardMetaPx(cols)

  if (lead && cols === 2) return (width * 4) / 3 + meta + ROW_GAP

  const rows = lead ? 2 : Math.ceil((end - start) / cols)
  return rows * ((card * 4) / 3 + meta + ROW_GAP)
}

/** Where the item at `pos` starts, down from the top of the grid. */
export const topOf = (
  blocks: Block[],
  pos: number,
  cols: number,
  width: number
): number => {
  let top = 0

  for (const block of blocks) {
    const height = blockHeight(block, cols, width)

    if (pos < block.end) {
      const i = pos - block.start
      if (!block.lead) {
        const rows = Math.ceil((block.end - block.start) / cols)
        return top + Math.floor(i / cols) * (height / rows)
      }
      return top + (i > cols - 2 ? height / 2 : 0)
    }

    top += height
  }

  return top
}

export function GridSkeleton() {
  return (
    <div className={GRID_CLASS}>
      {Array.from({ length: FIRST_PAINT }, (_, i) => (
        <div className={cn('flex flex-col', !i && LEAD_CLASS.left)} key={i}>
          <div
            className={cn(
              'bg-muted squircle-12 relative aspect-3/4 overflow-hidden',
              !i && 'sm:aspect-auto sm:flex-1'
            )}>
            <ImageLoader phase={i * 260} />
          </div>
          <div className={cn('space-y-2 pt-3', CARD_META)}>
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3.5 w-2/5" />
          </div>
        </div>
      ))}
    </div>
  )
}
