import type { CanonicalCategory, SizeFamily } from '~/lib/catalog-types'

/** Expanded option-axis matchers for Size and Color across Shopify/Woo/Squarespace stores. */
export const SIZE_OPTION_RE =
  /^(?:(?:product|us|uk|eu|adult|womens?|mens?|shoe|bra|band|cup|waist|pant|jeans?)\s+)?sizes?$|\(size\)$/i

export const COLOR_OPTION_RE =
  /^(?:(?:product|group|item)\s+)?(?:colou?rs?|shades?|finish(?:es)?|prints?)$/i

export const ALPHA_ORDER = [
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  '1X',
  '2X',
  '3X',
  '4X',
  '5X',
  '6X'
] as const

export const DRESS_US_ORDER = [
  '00',
  '0',
  '2',
  '4',
  '6',
  '8',
  '10',
  '12',
  '14',
  '16'
] as const

export const WAIST_ORDER = Array.from({ length: 20 }, (_, i) => String(23 + i)) // 23..42

export const BRA_BANDS = [30, 32, 34, 36, 38, 40] as const
export const BRA_CUPS = ['A', 'B', 'C', 'D', 'DD', 'DDD', 'E', 'F', 'G', 'H'] as const
export const BRA_ORDER: string[] = BRA_BANDS.flatMap(b =>
  BRA_CUPS.map(c => `${b}${c}`)
)

export const SHOE_US_ORDER: string[] = Array.from({ length: 19 }, (_, i) => {
  const n = 4 + i * 0.5
  return Number.isInteger(n) ? String(n) : String(n)
}) // 4, 4.5, 5, ..., 13

export const ONE_SIZE_ORDER = ['OS'] as const

/** Canonical order rank map for every size key (`family:value` and bare canonical values). */
const FAMILY_ORDERS: Record<SizeFamily, readonly string[]> = {
  alpha: ALPHA_ORDER,
  one_size: ONE_SIZE_ORDER,
  dress_us: DRESS_US_ORDER,
  waist: WAIST_ORDER,
  bra: BRA_ORDER,
  shoe_us: SHOE_US_ORDER,
  kids: []
}

export const SIZE_FAMILY_LABELS: Record<Exclude<SizeFamily, 'kids'>, string> = {
  alpha: 'Apparel',
  dress_us: 'Dress',
  waist: 'Waist',
  bra: 'Bra',
  shoe_us: 'Shoes',
  one_size: 'One Size'
}

export const SIZE_FAMILY_DISPLAY_ORDER: Exclude<SizeFamily, 'kids'>[] = [
  'alpha',
  'dress_us',
  'waist',
  'bra',
  'shoe_us',
  'one_size'
]

/** Encode a canonical size token with its family so numeric collisions (e.g. dress 6 vs shoe 6) never mix. */
export const sizeKey = (family: SizeFamily, code: string): string =>
  `${family}:${code}`

export const parseSizeKey = (
  key: string
): { family: SizeFamily; code: string } | null => {
  const at = key.indexOf(':')
  if (at <= 0) return null
  return {
    family: key.slice(0, at) as SizeFamily,
    code: key.slice(at + 1)
  }
}

export const compareCanonicalSizes = (
  family: SizeFamily,
  a: string,
  b: string
): number => {
  const order = FAMILY_ORDERS[family]
  if (order.length) {
    const ia = order.indexOf(a)
    const ib = order.indexOf(b)
    if (ia !== -1 && ib !== -1) return ia - ib
    if (ia !== -1) return -1
    if (ib !== -1) return 1
  }
  const na = Number.parseFloat(a)
  const nb = Number.parseFloat(b)
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) {
    return na - nb
  }
  return a.localeCompare(b)
}

/**
 * Bidirectional apparel size equivalence table shared by server and client.
 * Maps alpha sizes to equivalent US dress & waist sizes and vice versa.
 */
export interface ApparelEquivalence {
  alpha: string
  dress: string[]
  waist: string[]
}

export const APPAREL_EQUIV: readonly ApparelEquivalence[] = [
  { alpha: 'XXS', dress: ['00', '0'], waist: ['23', '24'] },
  { alpha: 'XS', dress: ['0', '2'], waist: ['24', '25'] },
  { alpha: 'S', dress: ['2', '4'], waist: ['26', '27'] },
  { alpha: 'M', dress: ['6', '8'], waist: ['28', '29'] },
  { alpha: 'L', dress: ['10', '12'], waist: ['30', '31'] },
  { alpha: 'XL', dress: ['12', '14'], waist: ['32', '33'] },
  { alpha: 'XXL', dress: ['14', '16'], waist: ['34', '35'] },
  { alpha: '1X', dress: ['14', '16'], waist: ['34', '36'] },
  { alpha: '2X', dress: ['16'], waist: ['36', '38'] }
]

const EQUIV_INDEX: Map<string, Set<string>> = (() => {
  const map = new Map<string, Set<string>>()
  const link = (a: string, b: string) => {
    let setA = map.get(a)
    if (!setA) {
      setA = new Set()
      map.set(a, setA)
    }
    setA.add(b)
    let setB = map.get(b)
    if (!setB) {
      setB = new Set()
      map.set(b, setB)
    }
    setB.add(a)
  }

  for (const row of APPAREL_EQUIV) {
    const aKey = sizeKey('alpha', row.alpha)
    for (const d of row.dress) {
      link(aKey, sizeKey('dress_us', d))
    }
    for (const w of row.waist) {
      link(aKey, sizeKey('waist', w))
    }
    for (const d of row.dress) {
      for (const w of row.waist) {
        link(sizeKey('dress_us', d), sizeKey('waist', w))
      }
    }
  }

  return map
})()

/** Given selected canonical `family:code` keys, expand with equivalent sizes across alpha/dress/waist. */
export const expandEquivalentSizes = (selectedKeys: Iterable<string>): Set<string> => {
  const out = new Set<string>()
  for (const key of selectedKeys) {
    out.add(key)
    const peers = EQUIV_INDEX.get(key)
    if (peers) {
      for (const p of peers) {
        out.add(p)
      }
    }
  }
  return out
}

const EU_TO_US_WOMEN_SHOE: Record<number, string> = {
  35: '5',
  35.5: '5.5',
  36: '6',
  36.5: '6.5',
  37: '7',
  37.5: '7.5',
  38: '8',
  38.5: '8.5',
  39: '9',
  39.5: '9.5',
  40: '10',
  40.5: '10.5',
  41: '11',
  41.5: '11.5',
  42: '12',
  43: '12.5',
  44: '13'
}

const ALPHA_ALIASES: Record<string, string> = {
  xxs: 'XXS',
  '2xs': 'XXS',
  'xx-small': 'XXS',
  'xx small': 'XXS',
  'extra extra small': 'XXS',
  'x-small': 'XS',
  'x small': 'XS',
  'extra small': 'XS',
  'extra-small': 'XS',
  xs: 'XS',
  petite: 'XS',
  p: 'XS',
  s: 'S',
  sm: 'S',
  small: 'S',
  m: 'M',
  md: 'M',
  med: 'M',
  medium: 'M',
  l: 'L',
  lg: 'L',
  lrg: 'L',
  large: 'L',
  xl: 'XL',
  'x-large': 'XL',
  'x large': 'XL',
  'extra large': 'XL',
  'extra-large': 'XL',
  xxl: 'XXL',
  '2xl': 'XXL',
  'xx-large': 'XXL',
  'xx large': 'XXL',
  'extra extra large': 'XXL',
  '1x': '1X',
  '2x': '2X',
  '3x': '3X',
  '3xl': '3X',
  '4x': '4X',
  '4xl': '4X',
  '5x': '5X',
  '5xl': '5X',
  '6x': '6X',
  '6xl': '6X'
}

const ONE_SIZE_RE =
  /^(?:o\/?s|osfa|osfm|one\s*size(?:\s*fits\s*(?:all|most))?|free\s*size|uni(?:versal)?)$/i

const KIDS_RE =
  /^(?:\d{1,2}\s*(?:t|y|yr|yrs|mo|mos|mth|months?)|\d{1,2}-\d{1,2}\s*(?:t|y|yr|yrs|mo|mos|m)|nb|newborn|infant|toddler|youth\s*[a-z0-9]+)$/i

const BRA_RE = /^(3[02468]|40)\s*(a{1,2}|b|c|d{1,3}|e|f|g|h)(?:\s*cup)?$/i

const CUP_TAGGED_ALPHA_RE = /^(xxs|xs|s|m|l|xl|xxl)\s*(?:dd|ddd|d\+|a\/b|c\/d|dd\+)$/i

const SHOE_TITLE_RE =
  /\b(shoe|shoes|boot|boots|heel|heels|sandal|sandals|sneaker|sneakers|loafer|loafers|flat|flats|mule|mules|clog|clogs|slide|slides|platform|platforms|pump|pumps|mary\s*jane|ballet|stiletto|wedge|slipper|espadrille|oxford)\b/i

const WAIST_TITLE_RE =
  /\b(jean|jeans|denim|pant|pants|trouser|trousers|short|shorts|skirt|skort|cargo|flare|flares|straight\s*leg|wide\s*leg|bootcut|low[- ]rise|high[- ]rise|mid[- ]rise|chino|culotte)\b/i

const BRA_TITLE_RE = /\b(bra|bralette|bustier|corset|underwire|balconette|demi|push[- ]up)\b/i

const normalizeAlphaSingle = (raw: string): string | null => {
  const s = raw.trim().toLowerCase().replace(/\./g, '')
  if (ALPHA_ALIASES[s]) return ALPHA_ALIASES[s]
  const cupTagged = CUP_TAGGED_ALPHA_RE.exec(s)
  if (cupTagged) return cupTagged[1].toUpperCase()
  return null
}

const expandAlphaRange = (start: string, end: string): string[] | null => {
  const i0 = ALPHA_ORDER.indexOf(start as (typeof ALPHA_ORDER)[number])
  const i1 = ALPHA_ORDER.indexOf(end as (typeof ALPHA_ORDER)[number])
  if (i0 === -1 || i1 === -1) return null
  const lo = Math.min(i0, i1)
  const hi = Math.max(i0, i1)
  if (hi - lo > 4) return null
  return ALPHA_ORDER.slice(lo, hi + 1) as unknown as string[]
}

const formatShoeNum = (n: number): string | null => {
  if (!Number.isFinite(n) || n < 4 || n > 13) return null
  const rounded = Math.round(n * 2) / 2
  if (Math.abs(rounded - n) > 0.01) return null
  return Number.isInteger(rounded) ? String(rounded) : String(rounded)
}

const mapEuShoe = (eu: number): string | null => {
  const rounded = Math.round(eu * 2) / 2
  return EU_TO_US_WOMEN_SHOE[rounded] ?? null
}

export interface ParseSizeContext {
  category?: CanonicalCategory | string | null
  title?: string
  siblingLabels?: string[]
}

export interface ParsedSize {
  family: SizeFamily | null
  canonicalSizes: string[]
}

const isShoeContext = (ctx: ParseSizeContext): boolean => {
  if (ctx.category === 'Shoes') return true
  if (ctx.title && SHOE_TITLE_RE.test(ctx.title)) return true
  if (ctx.siblingLabels?.length) {
    // Siblings with half sizes (6.5, 7.5), W/M dual-gender, or EU 35..44 with shoe hints.
    let halfCount = 0
    let euCount = 0
    let dualGender = 0
    for (const s of ctx.siblingLabels) {
      const t = s.trim()
      if (/^(?:[4-9]|1[0-3])\.5(?:\s*[wm])?$/i.test(t)) halfCount++
      if (/\b\d+(?:\.\d)?\s*w\b.*\b\d+(?:\.\d)?\s*m\b/i.test(t)) dualGender++
      if (/^(?:eu|it|fr)\s*(?:3[5-9]|4[0-4])(?:\.5)?$/i.test(t)) euCount++
    }
    if (halfCount >= 1 || dualGender >= 1 || euCount >= 1) return true
  }
  return false
}

const isWaistContext = (ctx: ParseSizeContext): boolean => {
  // Shoe context always wins over waist heuristics (EU 35..42 overlaps waist 35..42).
  if (isShoeContext(ctx)) return false
  if (ctx.category === 'Bottoms') return true
  if (ctx.title && WAIST_TITLE_RE.test(ctx.title)) return true
  if (ctx.siblingLabels?.length) {
    let waistCount = 0
    let hasUnder35 = false
    for (const s of ctx.siblingLabels) {
      const m = /^(?:w\s*)?(2[3-9]|3[0-9]|4[0-2])(?:\s*[x\/]\s*\d{2})?$/i.exec(s.trim())
      if (m) {
        waistCount++
        if (Number.parseInt(m[1], 10) < 35) hasUnder35 = true
      }
    }
    // Require at least one sibling < 35 so EU shoe runs (36, 37, 38, 39, 40) are never mistaken for waist.
    if (waistCount >= 3 && hasUnder35) return true
  }
  return false
}

const DESIGNER_NUMERIC_TO_ALPHA: Record<string, string> = {
  '0': 'XS',
  '1': 'S',
  '2': 'M',
  '3': 'L',
  '4': 'XL',
  '5': 'XXL'
}

const isDesignerNumericContext = (ctx: ParseSizeContext): boolean => {
  if (isShoeContext(ctx) || !ctx.siblingLabels?.length) return false
  let smallIntCount = 0
  let hasOddSmall = false
  for (const s of ctx.siblingLabels) {
    const t = s.trim().replace(/^(?:size|sz)\s*/i, '')
    if (/^[0-5]$/.test(t)) {
      smallIntCount++
      if (t === '1' || t === '3' || t === '5') hasOddSmall = true
    } else if (/^(?:6|8|10|12|14|16)$/.test(t)) {
      // Presence of standard even US dress sizes means this is a US dress run, not 0-4 vanity sizing.
      return false
    }
  }
  return hasOddSmall && smallIntCount >= 2
}

const isDressUsContext = (ctx: ParseSizeContext): boolean => {
  if (!ctx.siblingLabels?.length) return false
  let evenCount = 0
  for (const s of ctx.siblingLabels) {
    const t = s.trim().replace(/^us\s*/i, '')
    if (/^(?:00|0|2|4|6|8|10|12|14|16)$/.test(t)) evenCount++
  }
  return evenCount >= 2
}

/**
 * Context-aware size parser that maps any raw variant size label to a canonical
 * family and one or more canonical size values (ranges expand, EU shoes map to US).
 */
export const parseSize = (
  rawLabel: string,
  ctx: ParseSizeContext = {}
): ParsedSize => {
  const cleaned = rawLabel
    .replace(/\u00a0/g, ' ')
    .replace(/\s*\((?:sold\s*out|out\s*of\s*stock|pre-?order|backorder|low\s*stock)\)\s*/gi, '')
    .replace(/\s*[-–—]\s*(?:sold\s*out|out\s*of\s*stock|pre-?order)\s*$/gi, '')
    .trim()

  if (!cleaned || /^(?:default(?:\s*title)?|n\/a|none)$/i.test(cleaned)) {
    return { family: null, canonicalSizes: [] }
  }

  // 1. Kids sizes stay isolated so "4T" or "6Y" never collides with adult dress/shoe.
  if (KIDS_RE.test(cleaned)) {
    return { family: 'kids', canonicalSizes: [cleaned.toUpperCase().replace(/\s+/g, '')] }
  }

  // 2. One size
  if (ONE_SIZE_RE.test(cleaned)) {
    return { family: 'one_size', canonicalSizes: ['OS'] }
  }

  // 3. Bra sizes (30A..40H)
  const braMatch = BRA_RE.exec(cleaned)
  if (braMatch) {
    const band = braMatch[1]
    const cup = braMatch[2].toUpperCase()
    return { family: 'bra', canonicalSizes: [`${band}${cup}`] }
  }

  // Bra range like "32B/C" or "32A-B"
  const braRange = /^(3[02468]|40)\s*([a-h])\s*[\/-]\s*([a-h]|dd)$/i.exec(cleaned)
  if (braRange) {
    return {
      family: 'bra',
      canonicalSizes: [
        `${braRange[1]}${braRange[2].toUpperCase()}`,
        `${braRange[1]}${braRange[3].toUpperCase()}`
      ]
    }
  }

  // 4. Dual-gender shoe notation: "6W 5M", "6W / 5M", "7/8W 6/7M", "W7 / M5.5"
  const dualShoeRange =
    /^(\d{1,2}(?:\.5)?)\s*[\/-]\s*(\d{1,2}(?:\.5)?)\s*w\b/i.exec(cleaned)
  if (dualShoeRange) {
    const a = formatShoeNum(Number.parseFloat(dualShoeRange[1]))
    const b = formatShoeNum(Number.parseFloat(dualShoeRange[2]))
    const list = [a, b].filter((x): x is string => !!x)
    if (list.length) return { family: 'shoe_us', canonicalSizes: list }
  }

  const dualShoeSingle =
    /(?:^|\b)(?:w\s*(\d{1,2}(?:\.5)?)|(\d{1,2}(?:\.5)?)\s*w)\b(?:[\s/|,_-]*(?:m\s*\d|(?:\d+(?:\.5)?\s*m)))?/i.exec(
      cleaned
    )
  if (dualShoeSingle && (isShoeContext(ctx) || /\bm\b/i.test(cleaned))) {
    const rawNum = dualShoeSingle[1] ?? dualShoeSingle[2]
    const n = formatShoeNum(Number.parseFloat(rawNum))
    if (n) return { family: 'shoe_us', canonicalSizes: [n] }
  }

  // 5. Explicit EU/IT/FR shoe sizes (e.g. "EU 38", "IT 37.5", "38 EU")
  const explicitEu =
    /^(?:(?:eu|it|fr)\s*(3[5-9]|4[0-4])(?:\.5)?|(3[5-9]|4[0-4])(?:\.5)?\s*(?:eu|it|fr))$/i.exec(
      cleaned
    )
  if (explicitEu) {
    const numStr = cleaned.match(/\d{2}(?:\.5)?/)?.[0]
    if (numStr) {
      const mapped = mapEuShoe(Number.parseFloat(numStr))
      if (mapped) return { family: 'shoe_us', canonicalSizes: [mapped] }
    }
  }

  // Explicit US shoe size ("US 7.5", "US 8W")
  const explicitUsShoe = /^us\s*(\d{1,2}(?:\.5)?)\s*w?$/i.exec(cleaned)
  if (explicitUsShoe && isShoeContext(ctx)) {
    const n = formatShoeNum(Number.parseFloat(explicitUsShoe[1]))
    if (n) return { family: 'shoe_us', canonicalSizes: [n] }
  }

  // 6. Pure single Alpha or cup-tagged Alpha ("S", "Extra Small", "SDD")
  const singleAlpha = normalizeAlphaSingle(cleaned)
  if (singleAlpha) {
    return { family: 'alpha', canonicalSizes: [singleAlpha] }
  }

  // Alpha with parenthetical US dress equivalent: "XS (0-2)", "S (4)", "Medium (6-8)"
  const alphaParen = /^([a-z0-9 -]+?)\s*\(\s*[\d\s/–-]+\s*\)$/i.exec(cleaned)
  if (alphaParen) {
    const inner = normalizeAlphaSingle(alphaParen[1])
    if (inner) return { family: 'alpha', canonicalSizes: [inner] }
  }

  // 7. Alpha ranges: "S/M", "XS/S", "XXS-M", "M - L", "S / M", "XS-S"
  const alphaRange =
    /^([a-z0-9]+(?:\s+[a-z]+)?)\s*[\/–-]\s*([a-z0-9]+(?:\s+[a-z]+)?)$/i.exec(
      cleaned
    )
  if (alphaRange) {
    const a = normalizeAlphaSingle(alphaRange[1])
    const b = normalizeAlphaSingle(alphaRange[2])
    if (a && b) {
      const expanded = expandAlphaRange(a, b)
      if (expanded) return { family: 'alpha', canonicalSizes: expanded }
      return { family: 'alpha', canonicalSizes: [a, b] }
    }
  }

  // 8. Waist with explicit syntax ("26x30", "28/32", "W27 L30", "W26", '28"') or non-shoe waist context
  const waistExplicit =
    /^(?:w\s*)?(2[3-9]|3[0-9]|4[0-2])(?:\s*(?:x|\/|\s+l)\s*\d{2}|\s*["”])?$/i.exec(
      cleaned
    )
  const hasExplicitWaistSyntax = /[xw"”l]/i.test(cleaned) || /^\d{2}\/\d{2}$/.test(cleaned)
  if (waistExplicit && (hasExplicitWaistSyntax || isWaistContext(ctx))) {
    return { family: 'waist', canonicalSizes: [waistExplicit[1]] }
  }

  // 9. Numeric sizes (disambiguated by context: shoe vs waist vs dress)
  const shoeCtx = isShoeContext(ctx)

  // Bare numeric range like "0-2", "2/4", "7-8", "37-38"
  const numRange =
    /^(?:us\s*)?(\d{1,2}(?:\.5)?)\s*[\/–-]\s*(\d{1,2}(?:\.5)?)$/i.exec(cleaned)
  if (numRange) {
    const n1 = Number.parseFloat(numRange[1])
    const n2 = Number.parseFloat(numRange[2])
    if (shoeCtx) {
      if (n1 >= 35 && n2 <= 44) {
        const a = mapEuShoe(n1)
        const b = mapEuShoe(n2)
        const list = [...new Set([a, b].filter((x): x is string => !!x))]
        if (list.length) return { family: 'shoe_us', canonicalSizes: list }
      }
      const a = formatShoeNum(n1)
      const b = formatShoeNum(n2)
      const list = [...new Set([a, b].filter((x): x is string => !!x))]
      if (list.length) return { family: 'shoe_us', canonicalSizes: list }
    }
    // Dress US range (e.g. "0-2", "4/6")
    const s1 = numRange[1]
    const s2 = numRange[2]
    if (
      DRESS_US_ORDER.includes(s1 as (typeof DRESS_US_ORDER)[number]) &&
      DRESS_US_ORDER.includes(s2 as (typeof DRESS_US_ORDER)[number])
    ) {
      const i1 = DRESS_US_ORDER.indexOf(s1 as (typeof DRESS_US_ORDER)[number])
      const i2 = DRESS_US_ORDER.indexOf(s2 as (typeof DRESS_US_ORDER)[number])
      const lo = Math.min(i1, i2)
      const hi = Math.max(i1, i2)
      if (hi - lo <= 3) {
        return {
          family: 'dress_us',
          canonicalSizes: DRESS_US_ORDER.slice(lo, hi + 1) as unknown as string[]
        }
      }
    }
  }

  // Bare single number (optional leading "US " or "Size ")
  const bareNum = /^(?:(?:us|size)\s*)?(00|\d{1,2}(?:\.5)?)$/i.exec(cleaned)
  if (bareNum) {
    const tok = bareNum[1]
    const n = Number.parseFloat(tok)

    if (shoeCtx) {
      if (n >= 35 && n <= 44) {
        const mapped = mapEuShoe(n)
        if (mapped) return { family: 'shoe_us', canonicalSizes: [mapped] }
      }
      const s = formatShoeNum(n)
      if (s) return { family: 'shoe_us', canonicalSizes: [s] }
    }

    // Half sizes outside shoes are practically always shoes
    if (tok.endsWith('.5') && n >= 4 && n <= 13) {
      const s = formatShoeNum(n)
      if (s) return { family: 'shoe_us', canonicalSizes: [s] }
    }

    // 35..44 on non-waist items (e.g. uncategorized footwear) -> EU shoe
    if (n >= 35 && n <= 44 && !isWaistContext(ctx) && !BRA_TITLE_RE.test(ctx.title ?? '')) {
      const mapped = mapEuShoe(n)
      if (mapped) return { family: 'shoe_us', canonicalSizes: [mapped] }
    }

    // 23..42 -> waist
    if (Number.isInteger(n) && n >= 23 && n <= 42) {
      return { family: 'waist', canonicalSizes: [String(n)] }
    }

    // Designer consecutive numeric vanity sizing (0/1/2/3/4 -> XS/S/M/L/XL, e.g. James Perse, Sandro, Zimmermann)
    if (
      DESIGNER_NUMERIC_TO_ALPHA[tok] &&
      isDesignerNumericContext(ctx)
    ) {
      return { family: 'alpha', canonicalSizes: [DESIGNER_NUMERIC_TO_ALPHA[tok]] }
    }

    // 00, 0, 2, 4, 6, 8, 10, 12, 14, 16 -> US dress
    if (
      DRESS_US_ORDER.includes(tok as (typeof DRESS_US_ORDER)[number]) &&
      (!shoeCtx || isDressUsContext(ctx))
    ) {
      return { family: 'dress_us', canonicalSizes: [tok] }
    }
  }

  return { family: null, canonicalSizes: [] }
}

/** Heuristic check for whether a list of option values represents sizes (used for Big Cartel etc.). */
export const looksLikeSizeValues = (
  values: string[],
  ctx: ParseSizeContext = {}
): boolean => {
  if (!values.length) return false
  let hits = 0
  for (const v of values) {
    const parsed = parseSize(v, { ...ctx, siblingLabels: values })
    if (parsed.family && parsed.canonicalSizes.length > 0) hits++
  }
  return hits / values.length >= 0.5
}
