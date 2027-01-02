import type { Product } from '~/../types'
import type { CanonicalCategory, CanonicalColor } from '~/lib/catalog-types'

export const CANONICAL_CATEGORIES: readonly CanonicalCategory[] = [
  'Tops',
  'Dresses',
  'Bottoms',
  'Outerwear',
  'Knitwear',
  'Sets',
  'Swim',
  'Intimates',
  'Shoes',
  'Bags',
  'Accessories'
] as const

export const CANONICAL_COLORS: readonly CanonicalColor[] = [
  'Black',
  'White / Ivory',
  'Grey',
  'Beige / Cream',
  'Brown',
  'Pink',
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Blue',
  'Purple',
  'Metallic',
  'Multi / Print'
] as const

/** Junk/non-merchandise SKU filter (shipping/route protection, return fees, gift stubs, $0 unavailable). */
const JUNK_SKU_RE =
  /\b(?:package[_\s-]?protection|shipping[_\s-]?protection|route[_\s-]?(?:package[_\s-]?)?protection|return[_\s-]?(?:protection|coverage|assurance|label)|redo[_\s-]?(?:checkout|returns?)|corso[_\s-]?green|order[_\s-]?protection|delivery[_\s-]?guarantee|seel[_\s-]?worry|priority[_\s-]?processing|tip\s+the\s+team|rush[_\s-]?shipping|gift[_\s-]?wrap(?:ping)?)\b/i

const JUNK_TYPE_RE =
  /^(?:insurance|protection|shipping|return|fee|service|addon|add-on|warranty|gift\s*wrap)$/i

export const isJunkProduct = (
  p: Pick<Product, 'title' | 'handle' | 'product_type'>,
  priceCents: number,
  anyAvailable: boolean
): boolean => {
  // Check only title, handle, and product_type — never tags (real items are
  // frequently tagged `gift-wrap` or `route-protection` by Shopify apps).
  const hay = `${p.title} ${p.handle} ${p.product_type}`
  if (JUNK_SKU_RE.test(hay)) return true
  if (p.product_type && JUNK_TYPE_RE.test(p.product_type.trim())) return true
  // $0 unavailable stubs (hidden placeholders, broken imports)
  if (priceCents <= 0 && !anyAvailable) return true
  return false
}

/** "Baby blanket" after a dash or slash is a colour name. */
const KIDS_TITLE_RE =
  /\b(?:kids'?|kid's|children's|toddlers?|tweens?|infants?|newborns?|little\s(?:girl|boy)s?)(?!\w)|(?<![-/–]\s)\bbaby\sblanket\b/i

const KIDS_TYPE_RE =
  /^(?:little\s+)?(?:girls?|boys?(?![\s-]*short)|tweens?|kids?|toddlers?|baby\s*(?:&|and)\s*toddler)\b/i

const KIDS_AGE_RE =
  /^\d{1,2}(?:\s*[-/]\s*\d{1,2})?\s*(?:t|y|yrs?|years?|mos?|months?)$/i

const ADULT_LETTER_RE = /^(?:x{0,3}s|m|x{0,4}l|\dxl?|small|medium|large)$/i

/**
 * Sizes that are only for kids as a run: 3-4 and 5-6, 0-3M and 3-6M, or heights
 * in cm. Belts stop short of 130, and 6/7M is a men's shoe.
 */
const isKidsRun = (sizes: string[]): boolean => {
  const ranges = sizes.flatMap(s => {
    const m = /^(\d{1,2})\s*[-/]\s*(\d{1,2})\s*(m?)$/i.exec(s)
    return m ? [{ from: +m[1], span: +m[2] - +m[1], months: !!m[3] }] : []
  })
  const years = ranges.filter(r => r.span === 1 && !r.months)
  const months = ranges.filter(r => r.span === 3 && r.from % 3 === 0)
  const numbers = sizes.filter(s => /^\d+$/.test(s)).map(Number)
  const isHeights =
    numbers.length > 1 &&
    numbers.every(n => n >= 80 && n <= 160 && n % 10 === 0) &&
    (Math.min(...numbers) >= 100 || Math.max(...numbers) >= 130)

  return (
    (years.length > 1 && Math.min(...years.map(r => r.from)) <= 4) ||
    months.length > 1 ||
    isHeights
  )
}

/**
 * Kids' clothes. Never read off plain "girl", "baby" or "boy" in a title, or off
 * tags: those are baby tees, boy shorts and bunny girls.
 */
export const isKidsProduct = (
  p: Pick<Product, 'title' | 'product_type'>,
  variantLabels: string[]
): boolean => {
  if (KIDS_TITLE_RE.test(p.title)) return true
  if (KIDS_TYPE_RE.test(`${p.product_type ?? ''}`.trim())) return true

  const sizes = [
    ...new Set(variantLabels.flatMap(l => l.split(' / ')).map(l => l.trim()))
  ]
  if (sizes.some(s => ADULT_LETTER_RE.test(s))) return false
  return sizes.some(s => KIDS_AGE_RE.test(s)) || isKidsRun(sizes)
}

/** Vendor dump types that carry zero real category signal and should be ignored. */
const VENDOR_DUMP_TYPE_RE =
  /^(?:womens?\s*apparel|mens?\s*(?:apparel|n\/a)|apparel|clothing|rtw|ready[- ]to[- ]wear|bundle|surprise|general|default|all|new|new\s*arrivals?|sale|clearance|featured|shop\s*all|merch|product|products|other|misc|miscellaneous|n\/a|none|unisex|women|men|womens|mens|collections?)$/i

const CATEGORY_RULES: readonly [RegExp, CanonicalCategory][] = [
  // Swim
  [
    /\b(?:bikini|swimsuit|swimwear|swim\s*top|swim\s*bottom|one[- ]piece\s*swim|monokini|tankini|sarong|rashguard|boardshort|cover[- ]?up)\b/i,
    'Swim'
  ],
  // Shoes
  [
    /\b(?:heels?|boots?|booties?|shoes?|sandals?|sneakers?|loafers?|flats?|mules?|clogs?|slides?|platforms?|pumps?|mary\s*janes?|stilettos?|wedges?|slippers?|espadrilles?|oxfords?|ballet\s*flats?|slingbacks?|kitten\s*heels?)\b/i,
    'Shoes'
  ],
  // Bags
  [
    /\b(?:handbag|tote|purse|clutch|shoulder\s*bag|crossbody|backpack|mini\s*bag|bucket\s*bag|hobo\s*bag|satchel|duffel|weekender|pouch|wristlet|baguette\s*bag|vanity\s*bag|makeup\s*bag|cosmetic\s*bag|\bbag\b)\b/i,
    'Bags'
  ],
  // Intimates (before Dresses/Tops so slip/bra/thong/corset lingerie routes right)
  [
    /\b(?:lingerie|thong|briefs?|cheeky|panty|panties|knickers?|garter|teddy|chemise|babydoll|negligee|bustier|bralette|demi\s*bra|balconette|push[- ]up\s*bra|underwire\s*bra|wireless\s*bra|triangle\s*bra|plunge\s*bra|\bbra\b|lounge\s*robe|silk\s*robe|kimono\s*robe|\brobe\b|pajama|pyjama|sleep\s*set|sleep\s*shirt|sleepwear|nightgown|boyshort|bodystocking|nipple\s*cover|pasties|shapewear|suspenders?\s*belt|hosiery|stockings?|thigh[- ]highs?)\b/i,
    'Intimates'
  ],
  // Sets (matching 2-piece sets, co-ords, tracksuits)
  [
    /\b(?:two[- ]piece|2[- ]piece|co[- ]?ord|matching\s*set|twin\s*set|lounge\s*set|knit\s*set|tracksuit|\bset\b)\b/i,
    'Sets'
  ],
  // Dresses (incl. rompers/jumpsuits/playsuits/gowns)
  [
    /\b(?:dress|dresses|gown|sundress|slip\s*dress|mini\s*dress|maxi\s*dress|midi\s*dress|romper|jumpsuit|playsuit|catsuit|unitard|caftan|kaftan|pinafore|sarafan)\b/i,
    'Dresses'
  ],
  // Outerwear (jackets, coats, blazers, trenches, bombers, puffers)
  [
    /\b(?:jacket|coat|blazer|trench|parka|puffer|bomber|anorak|windbreaker|peacoat|overcoat|moto\s*jacket|leather\s*jacket|denim\s*jacket|faux\s*fur|shearling|cape|poncho|vest\s*coat|outerwear|shacket|bolero\s*jacket)\b/i,
    'Outerwear'
  ],
  // Knitwear (sweaters, cardigans, pullovers, cashmere knits)
  [
    /\b(?:sweater|cardigan|pullover|knitwear|cashmere\s*(?:crew|v-?neck|turtleneck|top|knit)|turtleneck|mockneck|crewneck\s*knit|cable\s*knit|ribbed\s*knit|shrug|bolero|jumper|knit\s*top|crochet\s*top)\b/i,
    'Knitwear'
  ],
  // Bottoms
  [
    /\b(?:skirt|skirts|mini\s*skirt|midi\s*skirt|maxi\s*skirt|skort|shorts?|pants?|trousers?|capris?|gauchos?|culottes?|jeans?|denim|leggings?|joggers?|sweatpants?|bloomers?|flares?|cargos?|chinos?|slacks?|bottoms?)\b/i,
    'Bottoms'
  ],
  // Tops
  [
    /\b(?:cami|camisole|tank|tee|t-?shirt|top|tops|blouse|shirt|corset|bodysuit|hoodie|sweatshirt|crop|baby\s*tee|halter|tube\s*top|bandeau|henley|polo|tunic|bustier\s*top|peplum|vest|jersey)\b/i,
    'Tops'
  ],
  // Accessories
  [
    /\b(?:belt|hat|cap|beanie|beret|scarf|gloves?|mittens?|socks?|tights?|sunglasses|eyewear|glasses|necklace|choker|pendant|earrings?|ring|bracelet|bangle|anklet|jewelry|jewellery|charm|hair\s*clip|claw\s*clip|scrunchie|headband|barrette|bow|ribbon|keychain|wallet|cardholder|plush|sticker|pin|brooch|tie|watch|umbrella|bandana|mask|perfume|fragrance|candle|accessories)\b/i,
    'Accessories'
  ]
]

const matchCategory = (text: string): CanonicalCategory | null => {
  if (!text) return null
  for (const [re, cat] of CATEGORY_RULES) {
    if (re.test(text)) return cat
  }
  return null
}

/**
 * Resolve one of the 11 canonical categories from product_type, title, and tags.
 * Vendor dump types like "WOMENS APPAREL" or "Bundle" are ignored.
 */
export const normalizeCategory = (
  title: string,
  productType?: string | null,
  tags?: string[]
): CanonicalCategory | null => {
  const cleanType = `${productType ?? ''}`.trim()

  // 1. Check title first when productType is missing or a vendor dump type;
  //    if productType is specific (e.g. "Dresses", "Lingerie"), match it cleanly.
  if (cleanType && !VENDOR_DUMP_TYPE_RE.test(cleanType)) {
    const exact = CANONICAL_CATEGORIES.find(
      c => c.toLowerCase() === cleanType.toLowerCase()
    )
    if (exact) return exact
    const fromType = matchCategory(cleanType)
    if (fromType) return fromType
  }

  // 2. Title
  const fromTitle = matchCategory(title)
  if (fromTitle) return fromTitle

  // 3. Tags
  if (tags?.length) {
    const fromTags = matchCategory(tags.join(' '))
    if (fromTags) return fromTags
  }

  return null
}

const COLOR_RULES: readonly [RegExp, CanonicalColor][] = [
  // Multi / Print first for explicit print names
  [
    /\b(?:multi(?:colou?r)?|rainbow|tie[- ]?dye|ombre|floral|flower|plaid|tartan|gingham|check(?:ered)?|stripe[ds]?|polka\s*dot|leopard|cheetah|zebra|animal\s*print|camo|camouflage|paisley|toile|jacquard\s*print|print(?:ed)?|patchwork|heart\s*print|star\s*print|cherry\s*print|butterfly)\b/i,
    'Multi / Print'
  ],
  // Metallic
  [
    /\b(?:gold(?:en)?|silver|chrome|metallic|pewter|bronze|copper|platinum|gunmetal|rose\s*gold|champagne\s*gold|glitter|sequin|rhinestone|crystal|mirror|foil|iridescent|holographic)\b/i,
    'Metallic'
  ],
  // Black
  [
    /\b(?:black|noir|onyx|ebony|obsidian|jet|midnight\s*black|pitch|caviar|coal|ink\s*black|nero)\b/i,
    'Black'
  ],
  // White / Ivory
  [
    /\b(?:white|ivory|snow|chalk|pearl|alabaster|milk|blanc|bianco|off[- ]?white|optic\s*white|pure\s*white|egret|cloud|bone|porcelain|bridal)\b/i,
    'White / Ivory'
  ],
  // Pink
  [
    /\b(?:pink|rose|blush|magenta|fuchsia|fuschia|hot\s*pink|baby\s*pink|bubblegum|ballet|petal|peony|raspberry|coral\s*pink|mauve|dusty\s*rose|salmon|flamingo|barbie|cotton\s*candy|hibiscus|carnation|pinky)\b/i,
    'Pink'
  ],
  // Red
  [
    /\b(?:red|crimson|scarlet|cherry|ruby|burgundy|wine|bordeaux|maroon|oxblood|garnet|vermilion|merlot|sangria|cabernet|brick|cardinal|rouge|rosso|chili|tomato|carmine|berry)\b/i,
    'Red'
  ],
  // Purple
  [
    /\b(?:purple|lavender|lilac|violet|plum|eggplant|aubergine|amethyst|orchid|wisteria|iris|periwinkle|grape|mulberry|indigo\s*purple|heather\s*purple|thistle)\b/i,
    'Purple'
  ],
  // Blue
  [
    /\b(?:blue|navy|cobalt|sapphire|denim|indigo|azure|cerulean|teal|turquoise|aqua|cyan|sky\s*blue|baby\s*blue|powder\s*blue|ice\s*blue|slate\s*blue|cornflower|royal\s*blue|ocean|marine|chambray|midnight|periwinkle\s*blue|steel\s*blue|bluebell)\b/i,
    'Blue'
  ],
  // Green
  [
    /\b(?:green|emerald|olive|sage|mint|forest|jade|kelly|lime|chartreuse|moss|pine|hunter|pistachio|matcha|khaki\s*green|avocado|fern|seafoam|eucalyptus|cypress|spruce|army\s*green|leaf|shamrock)\b/i,
    'Green'
  ],
  // Yellow
  [
    /\b(?:yellow|lemon|butter(?:cup)?|mustard|marigold|canary|sunflower|saffron|amber|honey|ochre|citrine|daffodil|chartreuse\s*yellow|maize|mimosa)\b/i,
    'Yellow'
  ],
  // Orange
  [
    /\b(?:orange|peach|apricot|tangerine|rust|terracotta|burnt\s*orange|coral|clementine|mandarin|persimmon|cantaloupe|pumpkin|papaya|copper\s*orange|cinnamon\s*orange|vermillion)\b/i,
    'Orange'
  ],
  // Brown
  [
    /\b(?:brown|chocolate|espresso|mocha|chestnut|walnut|mahogany|cocoa|coffee|caramel|toffee|cognac|camel|umber|sienna|taupe\s*brown|cinnamon|hazel|hazelnut|bark|cedar|tobacco|fudge|truffle|umber|bronze\s*brown)\b/i,
    'Brown'
  ],
  // Beige / Cream
  [
    /\b(?:beige|cream|ecru|oat(?:meal)?|sand|stone|khaki|tan|nude|champagne|vanilla|linen|bisque|taupe|fawn|buff|wheat|almond|latte|cashmere\s*beige|parchment|putty|natural|blond|biscuit|warm\s*neutral)\b/i,
    'Beige / Cream'
  ],
  // Grey
  [
    /\b(?:gr[ae]y|charcoal|slate|ash|heather\s*gr[ae]y|smoke|graphite|steel|pewter\s*gr[ae]y|dove|fog|granite|zinc|iron|silver\s*gr[ae]y|storm)\b/i,
    'Grey'
  ]
]

export const normalizeColorText = (text: string | null | undefined): CanonicalColor | null => {
  const s = `${text ?? ''}`.trim()
  if (!s) return null
  for (const [re, family] of COLOR_RULES) {
    if (re.test(s)) return family
  }
  return null
}

/** Extract color from structured tags (`clr-dscrp::*`, `[color:*]`, `color:*`, `colour:*`) or title (`IN PINK`). */
export const extractColorFromMetadata = (
  title: string,
  tags?: string[]
): CanonicalColor | null => {
  // 1. Structured tags first (high precision)
  for (const rawTag of tags ?? []) {
    const tag = rawTag.trim()
    const structured =
      /^(?:clr-dscrp::|color::|colour::|color:|colour:|color_|\[color:|\[colour:)(.+?)\]?$/i.exec(
        tag
      )
    if (structured) {
      const hit = normalizeColorText(structured[1].replace(/[_-]/g, ' '))
      if (hit) return hit
    }
  }

  // 2. Explicit title color phrase ("... IN PINK", "... - Black", "... / Ivory")
  const inColor = /\bin\s+([a-z][a-z\s/-]{1,24})$/i.exec(title.trim())
  if (inColor) {
    const hit = normalizeColorText(inColor[1])
    if (hit) return hit
  }

  const dashColor = /\s[-–—\/|]\s([a-z][a-z\s]{1,24})$/i.exec(title.trim())
  if (dashColor) {
    const hit = normalizeColorText(dashColor[1])
    if (hit) return hit
  }

  // 3. Anywhere in title
  return normalizeColorText(title)
}

const parseNumericPrice = (
  raw: string | number | null | undefined
): number => {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : 0
  }

  const text = `${raw ?? ''}`.trim()
  if (!text) return 0

  const match = text.match(/(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:([.,])(\d{1,2}))?/)
  if (!match) return 0

  let whole = match[1].replace(/[.,\s]/g, '')
  const frac = match[3] ?? '00'

  if (!match[3] && /[.,]\d{1,2}$/.test(match[1])) {
    const parts = match[1].split(/[.,]/)
    const dec = parts.pop() ?? '00'
    whole = parts.join('').replace(/\s/g, '')
    const n = Number.parseFloat(`${whole}.${dec}`)
    return Number.isFinite(n) && n >= 0 ? n : 0
  }

  const n = Number.parseFloat(`${whole}.${frac}`)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

export const priceToCents = (raw: string | number | null | undefined): number =>
  Math.round(parseNumericPrice(raw) * 100)

/**
 * Compute canonical product priceCents from min available variant price (> 0),
 * falling back to min variant price (> 0), then product-level price.
 */
export const computeProductPriceCents = (
  variants: { priceCents: number; available: boolean }[],
  fallbackPrice?: string | number | null
): number => {
  let minAvail = Infinity
  let minAny = Infinity

  for (const v of variants) {
    if (v.priceCents > 0) {
      if (v.priceCents < minAny) minAny = v.priceCents
      if (v.available && v.priceCents < minAvail) minAvail = v.priceCents
    }
  }

  if (Number.isFinite(minAvail)) return minAvail
  if (Number.isFinite(minAny)) return minAny
  return priceToCents(fallbackPrice)
}
