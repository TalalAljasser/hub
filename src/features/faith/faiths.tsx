import type { ReactNode } from 'react'
import { msg } from '../../i18n'
import type { Go } from '../../lib/hooks'
import type { Profile } from '../../lib/profile'
import { PrayerPage } from '../../pages/Prayer'
import { CalendarTab } from './CalendarTab'
import { DhikrTab } from './DhikrTab'
import { FastingTab } from './FastingTab'
import { MosquesTab } from './MosquesTab'
import { QiblaTab } from './QiblaTab'
import { QuranTab } from './QuranTab'
import { ZakatTab } from './ZakatTab'

export interface FaithTab {
  /** Shown in the address as ?tab= (the first tab has none) */
  value: string
  /** English, marked with msg(): show it with t() */
  label: string
  render: (p: { go: Go }) => ReactNode
}

export type FaithId = Exclude<Profile['faith'], 'none'>

/**
 * The tabs each faith brings to the Faith section (Profile → faith picks one). Only
 * Islam for now; another faith adds its own entry here with its own tabs.
 *
 * Order matters: on a phone the first five show in the tab bar and the rest sit under
 * More, so the everyday ones come first. The first tab opens when no ?tab= is given.
 */
export const FAITH_TABS: Record<FaithId, FaithTab[]> = {
  islam: [
    { value: 'prayer', label: msg('Prayer'), render: ({ go }) => <PrayerPage go={go} /> },
    { value: 'quran', label: msg('Quran'), render: () => <QuranTab /> },
    { value: 'dhikr', label: msg('Dhikr'), render: () => <DhikrTab /> },
    { value: 'qibla', label: msg('Qibla'), render: ({ go }) => <QiblaTab go={go} /> },
    { value: 'fasting', label: msg('Fasting'), render: ({ go }) => <FastingTab go={go} /> },
    { value: 'mosques', label: msg('Mosques'), render: ({ go }) => <MosquesTab go={go} /> },
    { value: 'calendar', label: msg('Calendar'), render: () => <CalendarTab /> },
    { value: 'zakat', label: msg('Zakat'), render: () => <ZakatTab /> },
  ],
}
