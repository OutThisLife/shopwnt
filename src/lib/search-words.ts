import damerau from 'damerau-levenshtein'

/** What she says, and what shops call it. Shop words stay exact. */
const MEANS: Record<string, string[]> = {
  onesie: ['bodysuit', 'romper', 'jumpsuit', 'catsuit', 'playsuit'],
  undie: ['panty', 'panties', 'thong', 'brief', 'underwear', 'g-string'],
  knicker: ['panty', 'panties', 'thong', 'brief', 'underwear'],
  jammie: ['pajama', 'pyjama', 'pj', 'sleepwear', 'nightwear'],
  pajama: ['pyjama', 'pj', 'sleepwear', 'nightwear'],
  pjs: ['pj', 'pajama', 'pyjama', 'sleepwear', 'nightwear'],
  nightie: ['nightgown', 'chemise', 'babydoll', 'slip dress'],
  lacy: ['lace'],
  lacey: ['lace'],
  silky: ['silk', 'satin'],
  sparkly: ['sequin', 'rhinestone', 'glitter', 'crystal'],
  shiny: ['latex', 'vinyl', 'pvc', 'satin', 'metallic'],
  fluffy: ['fuzzy', 'faux fur', 'plush'],
  fuzzy: ['fluffy', 'faux fur', 'plush'],
  seethrough: ['sheer', 'mesh'],
  kitty: ['cat'],
  jewelry: ['necklace', 'earring', 'bracelet', 'choker'],
  jewellery: ['jewelry', 'necklace', 'earring', 'bracelet', 'choker'],
  trouser: ['pants'],
  sweats: ['sweatpants', 'sweatshirt', 'jogger'],
  jogger: ['sweatpants'],
  jumper: ['sweater', 'pullover'],
  tights: ['hosiery', 'pantyhose'],
  heel: ['pump', 'stiletto']
}

/** Talk, not shopping. Dropped as long as something else is left. */
const TALK = new Set(
  `want wanna need gimme give get show find see buy looking something smth sth
   some any stuff thing things like kinda sorta maybe pls plz please the and for
   with that this thats really very super lol lmao idk umm uhh hey babe
   cute pretty nice hot sexy slutty fucking fuckin fkn ass asf shit damn`.split(
    /\s+/
  )
)

const PHRASES: [RegExp, string][] = [
  [/\b(?:less|cheaper) than\b/g, 'under'],
  [/\bmore than\b/g, 'over'],
  [/(\d)\s*(?:bucks?|dollars?|usd)\b/g, '$1'],
  [/\bextra small\b/g, 'xs'],
  [/\bextra large\b/g, 'xl'],
  [/\bsee[\s-]?thr(?:ough|u)\b/g, 'seethrough'],
  [/\bt[\s-]shirts?\b/g, 'shirt']
]

const KEEPS_ITS_S = new Set(['shorts', 'tights', 'sweats', 'pants', 'glasses'])

const singular = (word: string) =>
  word.length > 3 && /[^s]s$/.test(word) && !KEEPS_ITS_S.has(word)
    ? word.slice(0, -1)
    : word

/** Typing slips between two words: a wrong, missing, extra or swapped letter. */
export const slips = (a: string, b: string): number => damerau(a, b).steps

/** Longer words can take more slips before they turn into something else. */
const slipsAllowed = (word: string) =>
  word.length < 4 ? 0 : word.length < 7 ? 1 : 2

/** Every word the loaded products use, and how many use it. */
export type Lexicon = Map<string, number>

export const buildLexicon = (texts: Iterable<string>): Lexicon => {
  const words: Lexicon = new Map()

  for (const text of texts) {
    for (const word of new Set(text.match(/\p{L}{3,}/gu))) {
      words.set(word, (words.get(word) ?? 0) + 1)
    }
  }

  return words
}

const closest = (
  word: string,
  lexicon: Lexicon,
  known: ReadonlySet<string>
): string | null => {
  const allowed = slipsAllowed(word)
  let best: string | null = null
  let bestScore = Infinity

  const weigh = (other: string, uses: number) => {
    if (Math.abs(other.length - word.length) > allowed) return
    const off = slips(word, other)
    if (off > allowed) return

    // Fewest slips, then the same first letter, then the more common word.
    const score = off + (other[0] === word[0] ? 0 : 0.5) + 0.4 / (uses + 1)
    if (score < bestScore) {
      best = other
      bestScore = score
    }
  }

  if (allowed) {
    for (const other of known) weigh(other, Infinity)
    for (const [other, uses] of lexicon) if (uses > 1) weigh(other, uses)
  }

  return best
}

/**
 * Reads a search the way it was meant: drops the chatter, fixes the typos, and
 * lets go of words no product has. `known` are words the search understands by
 * itself, like colors.
 */
export const readSearch = (
  raw: string,
  lexicon: Lexicon,
  known: ReadonlySet<string>
): { text: string; corrected: boolean } => {
  let text = raw.toLowerCase().trim()
  for (const [from, to] of PHRASES) text = text.replace(from, to)

  const words = text.split(/\s+/).filter(Boolean)
  const wanted = words.filter(w => !TALK.has(w))
  const vocabulary = [...lexicon.keys()]
  let corrected = false

  const read = (wanted.length ? wanted : words).flatMap(word => {
    const plain = singular(word)

    if (
      !/^\p{L}{3,}$/u.test(word) ||
      known.has(word) ||
      plain in MEANS ||
      lexicon.has(plain)
    )
      return word

    // Still typing it, or close enough: "dres" is a dress.
    const whole =
      word.length > 3 && [...known].find(w => w.startsWith(word))
    if (whole) return whole
    if (vocabulary.some(w => w.startsWith(plain))) return word

    const fixed = closest(word, lexicon, known)
    if (fixed) corrected = true
    return fixed ?? []
  })

  return { text: read.length ? read.join(' ') : text, corrected }
}

/** Tests a product's text for a word or anything it means. */
export const wordTest = (word: string): ((text: string) => boolean) => {
  const plain = singular(word)
  const means = MEANS[plain]
  if (!means) return text => text.includes(plain)

  const starts = new RegExp(
    `\\b(?:${plain}|(?:${means.join('|')})(?:e?[sd])?\\b)`
  )
  return text => starts.test(text)
}

export const SLANG = Object.keys(MEANS)
