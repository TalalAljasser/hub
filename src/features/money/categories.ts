/** Category used for money in when nothing more specific was typed. */
export const INCOME = 'Income'
export const OTHER = 'Other'

/**
 * Words that point at a category. A word matches when it starts with the
 * keyword, so "grocer" covers grocery/groceries and "mcdonald" McDonald's;
 * a trailing $ means the whole word ("train$" isn't "training").
 * Checked in this order (Food before Transport so "Uber Eats" is food).
 * Each list has everyday words and worldwide brands first, then regional shops (Gulf, UK).
 */
const KEYWORDS: [string, string[]][] = [
  [
    'Coffee',
    [
      'coffee', 'cafe', 'café', 'latte', 'espresso', 'cappuccino', 'starbucks', 'dunkin', 'hortons', 'nespresso', 'pret$',
      'barns$', 'costa$',
    ],
  ],
  [
    'Food',
    [
      'restaurant', 'lunch', 'dinner', 'breakfast', 'burger', 'pizza', 'sushi', 'kebab', 'taco', 'snack', 'mcdonald',
      'kfc', 'domino', 'chipotle', 'popeyes', 'nando', 'ubereats', 'eats$', 'doordash', 'grubhub', 'justeat',
      'glovo', 'wolt$', 'foodpanda', 'zomato', 'swiggy', 'deliveroo', 'shawarma', 'albaik', 'hungerstation', 'jahez',
      'talabat', 'mrsool', 'keeta',
    ],
  ],
  [
    'Groceries',
    [
      'grocer', 'supermarket', 'walmart', 'costco', 'kroger', 'safeway', 'publix', 'instacart', 'carrefour', 'aldi', 'lidl',
      'spar$', 'woolworths', 'coles$', 'rewe$', 'edeka', 'tesco', 'sainsbury', 'waitrose', 'asda', 'morrisons', 'tamimi',
      'danube', 'panda$', 'lulu$', 'othaim',
    ],
  ],
  [
    'Transport',
    [
      'taxi', 'fuel', 'petrol', 'parking', 'toll$', 'metro$', 'bus$', 'train$', 'trains$', 'uber', 'lyft', 'bolt$',
      'grab$', 'didi$', 'ola$', 'shell$', 'bp$', 'esso$', 'chevron', 'exxon', 'texaco', 'careem', 'jeeny', 'aldrees', 'sasco',
      'tfl$',
    ],
  ],
  [
    'Shopping',
    [
      'amazon', 'ebay', 'etsy', 'aliexpress', 'temu', 'shein', 'target$', 'ikea', 'zara', 'uniqlo', 'nike', 'adidas',
      'sephora', 'decathlon', 'primark', 'asos$', 'noon$', 'namshi', 'jarir',
    ],
  ],
  [
    'Bills',
    [
      'electricity', 'internet', 'rent$', 'insurance', 'bill$', 'bills$', 'netflix', 'spotify', 'youtube', 'apple$',
      'icloud', 'google$', 'microsoft', 'adobe', 'dropbox', 'disney', 'hulu', 'hbo$', 'paramount', 'openai', 'chatgpt',
      'verizon', 'vodafone', 'stc$', 'mobily', 'zain$', 'shahid', 'osn$',
    ],
  ],
  [
    'Fun',
    [
      'cinema', 'movie', 'game', 'concert', 'bowling', 'playstation', 'steam', 'xbox', 'nintendo', 'ticketmaster', 'imax',
      'vox$', 'muvi',
    ],
  ],
  ['Health', ['pharmacy', 'doctor', 'gym', 'clinic', 'hospital', 'dentist', 'fitness', 'cvs$', 'walgreens', 'nahdi', 'dawaa']],
  ['Education', ['book$', 'books$', 'course', 'tuition', 'stationery', 'university', 'udemy', 'coursera', 'duolingo', 'skillshare']],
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
