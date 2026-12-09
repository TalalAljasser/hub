import { msg } from '../../i18n'
import type { Dhikr } from '../../types'

export type Period = 'morning' | 'evening'

export interface BuiltInDhikr {
  id: string
  /** English, marked with msg(): show with t() */
  label: string
  text: string
  count: number
  when: Period | 'both'
}

/** The built-in morning and evening adhkar, in the order they're read. */
export const BUILT_IN_ADHKAR: BuiltInDhikr[] = [
  {
    id: 'kursi',
    label: msg('Ayat al-Kursi'),
    count: 1,
    when: 'both',
    text: 'الله لا إله إلا هو الحي القيوم لا تأخذه سنة ولا نوم له ما في السماوات وما في الأرض من ذا الذي يشفع عنده إلا بإذنه يعلم ما بين أيديهم وما خلفهم ولا يحيطون بشيء من علمه إلا بما شاء وسع كرسيه السماوات والأرض ولا يئوده حفظهما وهو العلي العظيم',
  },
  {
    id: 'ikhlas',
    label: msg('Al-Ikhlas'),
    count: 3,
    when: 'both',
    text: 'قل هو الله أحد ۝ الله الصمد ۝ لم يلد ولم يولد ۝ ولم يكن له كفوا أحد',
  },
  {
    id: 'falaq',
    label: msg('Al-Falaq'),
    count: 3,
    when: 'both',
    text: 'قل أعوذ برب الفلق ۝ من شر ما خلق ۝ ومن شر غاسق إذا وقب ۝ ومن شر النفاثات في العقد ۝ ومن شر حاسد إذا حسد',
  },
  {
    id: 'nas',
    label: msg('An-Nas'),
    count: 3,
    when: 'both',
    text: 'قل أعوذ برب الناس ۝ ملك الناس ۝ إله الناس ۝ من شر الوسواس الخناس ۝ الذي يوسوس في صدور الناس ۝ من الجنة والناس',
  },
  {
    id: 'asbahna',
    label: msg('Entering the morning'),
    count: 1,
    when: 'morning',
    text: 'أصبحنا وأصبح الملك لله، والحمد لله، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير',
  },
  {
    id: 'amsayna',
    label: msg('Entering the evening'),
    count: 1,
    when: 'evening',
    text: 'أمسينا وأمسى الملك لله، والحمد لله، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير',
  },
  {
    id: 'bika-asbahna',
    label: msg('By You we live'),
    count: 1,
    when: 'morning',
    text: 'اللهم بك أصبحنا، وبك أمسينا، وبك نحيا، وبك نموت، وإليك النشور',
  },
  {
    id: 'bika-amsayna',
    label: msg('By You we live'),
    count: 1,
    when: 'evening',
    text: 'اللهم بك أمسينا، وبك أصبحنا، وبك نحيا، وبك نموت، وإليك المصير',
  },
  {
    id: 'sayyid-istighfar',
    label: msg('Sayyid al-Istighfar'),
    count: 1,
    when: 'both',
    text: 'اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك، وأنا على عهدك ووعدك ما استطعت، أعوذ بك من شر ما صنعت، أبوء لك بنعمتك علي، وأبوء بذنبي فاغفر لي، فإنه لا يغفر الذنوب إلا أنت',
  },
  {
    id: 'bismillah',
    label: msg('In the name of Allah'),
    count: 3,
    when: 'both',
    text: 'بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم',
  },
  {
    id: 'raditu',
    label: msg('Pleased with Allah'),
    count: 3,
    when: 'both',
    text: 'رضيت بالله ربا، وبالإسلام دينا، وبمحمد صلى الله عليه وسلم نبيا',
  },
  {
    id: 'kalimat',
    label: msg('Seeking protection'),
    count: 3,
    when: 'evening',
    text: 'أعوذ بكلمات الله التامات من شر ما خلق',
  },
  {
    id: 'hasbi',
    label: msg('Allah is enough for me'),
    count: 7,
    when: 'both',
    text: 'حسبي الله لا إله إلا هو عليه توكلت وهو رب العرش العظيم',
  },
  {
    id: 'subhan-bihamdih',
    label: msg('Glory and praise'),
    count: 100,
    when: 'both',
    text: 'سبحان الله وبحمده',
  },
  {
    id: 'tahlil',
    label: msg('Declaring His oneness'),
    count: 10,
    when: 'both',
    text: 'لا إله إلا الله وحده لا شريك له، له الملك وله الحمد، وهو على كل شيء قدير',
  },
]

/** One dhikr on a morning or evening list: built-in, or one the user added. */
export interface ListedDhikr {
  /** Progress key: 'b:<id>' for built-ins, 'u:<id>' for the user's own */
  key: string
  label?: string
  text: string
  count: number
  own?: Dhikr
}

/** The list for a period: the built-ins, then the user's own (by order). */
export function adhkarFor(period: Period, own: Dhikr[] = []): ListedDhikr[] {
  const builtIn = BUILT_IN_ADHKAR.filter((d) => d.when === 'both' || d.when === period).map((d) => ({
    key: `b:${d.id}`,
    label: d.label,
    text: d.text,
    count: d.count,
  }))
  const mine = own
    .filter((d) => d.when === 'any' || d.when === period)
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
    .map((d) => ({ key: `u:${d.id}`, text: d.text, count: Math.max(1, d.count), own: d }))
  return [...builtIn, ...mine]
}

/** Morning adhkar until Asr (or 3 pm when prayer times aren't known), evening after. */
export function defaultPeriod(now: Date, asr?: Date | null): Period {
  if (asr) return now < asr ? 'morning' : 'evening'
  return now.getHours() < 15 ? 'morning' : 'evening'
}

/* ---------- Daily progress (per device) ---------- */

export interface AdhkarProgress {
  /** yyyy-MM-dd the counts belong to; anything older starts afresh */
  date: string
  /** '<period>:<key>' -> times said */
  counts: Record<string, number>
}

export const ADHKAR_KEY = 'faith-adhkar'
export const EMPTY_PROGRESS: AdhkarProgress = { date: '', counts: {} }

export const progressKey = (period: Period, key: string) => `${period}:${key}`

/** Today's counts (empty when the stored ones are from another day). */
export function countsFor(p: AdhkarProgress | undefined, today: string): Record<string, number> {
  return p && p.date === today ? p.counts : {}
}

/** One more recitation of a dhikr today, never past its count. */
export function bump(p: AdhkarProgress | undefined, today: string, key: string, max: number): AdhkarProgress {
  const counts = { ...countsFor(p, today) }
  counts[key] = Math.min(max, (counts[key] ?? 0) + 1)
  return { date: today, counts }
}

/* ---------- Tasbih ---------- */

export type TasbihMode = 'free' | 'sequence'

export interface TasbihState {
  mode: TasbihMode
  /** Count in free mode */
  free: number
  /** Count within the current step of the sequence */
  count: number
  /** Step of the 33/33/34 sequence (0-2) */
  step: number
  /** Full 33/33/34 rounds finished */
  rounds: number
}

export const TASBIH_KEY = 'faith-tasbih'
export const DEFAULT_TASBIH: TasbihState = { mode: 'free', free: 0, count: 0, step: 0, rounds: 0 }

/** Each phrase in Arabic, with how it's written in English letters (`label`, for English only). */
export const SEQUENCE = [
  { text: 'سبحان الله', label: 'SubhanAllah', target: 33 },
  { text: 'الحمد لله', label: 'Alhamdulillah', target: 33 },
  { text: 'الله أكبر', label: 'Allahu akbar', target: 34 },
] as const

/** One tap. In the sequence, moves on to the next phrase when one is complete. */
export function tasbihTap(s: TasbihState): { state: TasbihState; advanced: boolean } {
  if (s.mode === 'free') return { state: { ...s, free: s.free + 1 }, advanced: false }
  const step = Math.min(Math.max(0, s.step), SEQUENCE.length - 1)
  const count = s.count + 1
  if (count < SEQUENCE[step].target) return { state: { ...s, step, count }, advanced: false }
  const last = step === SEQUENCE.length - 1
  return {
    state: { ...s, count: 0, step: last ? 0 : step + 1, rounds: last ? s.rounds + 1 : s.rounds },
    advanced: true,
  }
}

/** Back to zero for the current mode (the other mode's count is kept). */
export function tasbihReset(s: TasbihState): TasbihState {
  return s.mode === 'free' ? { ...s, free: 0 } : { ...s, count: 0, step: 0, rounds: 0 }
}
