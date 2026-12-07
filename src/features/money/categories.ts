/** Category used for money in when nothing more specific was typed. */
export const INCOME = 'Income'
export const OTHER = 'Other'

/**
 * Words that point at a category. A word matches when it starts with the
 * keyword, so "grocer" covers grocery/groceries and "mcdonald" McDonald's;
 * a trailing $ means the whole word ("train$" isn't "training").
 * Checked in this order (Food before Transport so "Uber Eats" is food).
 */
const KEYWORDS: [string, string[]][] = [
  ['Coffee', ['coffee', 'starbucks', 'cafe', 'café', 'latte', 'espresso', 'cappuccino', 'dunkin', 'barns$', 'costa$']],
  [
    'Food',
    [
      'restaurant', 'lunch', 'dinner', 'breakfast', 'burger', 'pizza', 'shawarma', 'mcdonald', 'kfc', 'albaik',
      'hungerstation', 'jahez', 'talabat', 'deliveroo', 'ubereats', 'eats$', 'mrsool', 'keeta', 'sushi', 'kebab', 'snack',
    ],
  ],
  [
    'Groceries',
    [
      'tamimi', 'danube', 'panda$', 'carrefour', 'lulu$', 'grocer', 'othaim', 'supermarket', 'tesco', 'sainsbury',
      'waitrose', 'aldi', 'lidl', 'asda', 'morrisons',
    ],
  ],
  ['Transport', ['uber', 'careem', 'taxi', 'fuel', 'petrol', 'metro$', 'parking', 'bolt$', 'train$', 'trains$', 'jeeny', 'aldrees', 'sasco', 'tfl$']],
  ['Shopping', ['amazon', 'noon$', 'shein', 'zara', 'ikea', 'namshi', 'jarir', 'aliexpress', 'temu', 'nike', 'adidas', 'uniqlo']],
  [
    'Bills',
    [
      'netflix', 'spotify', 'youtube', 'apple$', 'icloud', 'stc$', 'mobily', 'zain$', 'electricity', 'internet', 'rent$',
      'shahid', 'osn$', 'disney', 'insurance', 'bill$', 'bills$',
    ],
  ],
  ['Fun', ['cinema', 'movie', 'game', 'playstation', 'steam', 'xbox', 'nintendo', 'vox$', 'muvi', 'concert', 'bowling']],
  ['Health', ['pharmacy', 'nahdi', 'doctor', 'gym', 'dawaa', 'clinic', 'hospital', 'dentist', 'fitness']],
  ['Education', ['book$', 'books$', 'course', 'tuition', 'udemy', 'coursera', 'stationery', 'university']],
]

/** Lower-case words, split on anything that isn't a letter or digit. */
export function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** The user's spelling of `name` if it's one of their categories (case-insensitive). */
export function findCategory(name: string, categories: string[]): string | undefined {
  const n = name.trim().toLowerCase()
  return categories.find((c) => c.trim().toLowerCase() === n)
}

/**
 * A category whose name is typed in the text as whole word(s), longest name
 * first ("Car wash" before "Car"). Returns the category and where it was typed.
 */
export function matchCategoryName(
  text: string,
  categories: string[],
): { category: string; match: string; index: number } | null {
  const sorted = [...categories].filter((c) => c.trim()).sort((a, b) => b.length - a.length)
  for (const c of sorted) {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${escape(c.trim())})(?=$|[^\\p{L}\\p{N}])`, 'iu')
    const m = re.exec(text)
    if (m) return { category: c, match: m[2], index: m.index + m[1].length }
  }
  return null
}

/** Category from keywords alone (e.g. "tamimi" → Groceries), or undefined. */
export function keywordCategory(text: string): string | undefined {
  const ws = words(text)
  for (const [cat, kws] of KEYWORDS) {
    if (ws.some((w) => kws.some((k) => (k.endsWith('$') ? w === k.slice(0, -1) : w.startsWith(k))))) return cat
  }
  return undefined
}

/**
 * Best category for a note or bank description: a category name typed in the
 * text, then the keyword map, else Other. Always one of `categories` when it can be.
 */
export function guessCategory(text: string, categories: string[]): string {
  const named = matchCategoryName(text, categories)
  if (named) return named.category
  const kw = keywordCategory(text)
  const mine = kw && findCategory(kw, categories)
  if (mine) return mine
  return findCategory(OTHER, categories) ?? OTHER
}
