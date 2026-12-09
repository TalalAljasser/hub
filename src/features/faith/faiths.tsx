import type { ReactNode } from 'react'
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
    { value: 'prayer', label: 'Prayer', render: ({ go }) => <PrayerPage go={go} /> },
    { value: 'quran', label: 'Quran', render: () => <QuranTab /> },
    { value: 'dhikr', label: 'Dhikr', render: () => <DhikrTab /> },
    { value: 'qibla', label: 'Qibla', render: ({ go }) => <QiblaTab go={go} /> },
    { value: 'fasting', label: 'Fasting', render: ({ go }) => <FastingTab go={go} /> },
    { value: 'mosques', label: 'Mosques', render: ({ go }) => <MosquesTab go={go} /> },
    { value: 'calendar', label: 'Calendar', render: () => <CalendarTab /> },
    { value: 'zakat', label: 'Zakat', render: () => <ZakatTab /> },
  ],
}
