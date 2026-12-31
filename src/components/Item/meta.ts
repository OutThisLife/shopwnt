/**
 * Height of everything under the photo, which the grid's row maths depends on.
 * Two-column phones get a second line for the title.
 */
export const CARD_META = 'h-[90px] sm:h-[74px]'
export const cardMetaPx = (cols: number): number => (cols === 2 ? 90 : 74)
