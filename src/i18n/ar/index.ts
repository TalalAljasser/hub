import type { Catalogue } from '..'

/*
 * The Arabic catalogue: English text → Arabic. One file per area so several people can
 * translate at once; they're merged here. Plural entries are keyed by the English plural
 * ('{n} tasks') and give Arabic's forms: zero, one, two, few (3–10), many (11–99), other.
 * i18n/catalogue.test.ts fails if a t()/tn() in the code has no Arabic here.
 */
export const AR: Catalogue = {}
