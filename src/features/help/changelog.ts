import { msg } from '../../i18n'

/*
 * What's new: the highlights of each version, shown once after Hub updates (WhatsNew.tsx)
 * and any time from Settings → About.
 *
 * When you bump the version in package.json, add an entry at the top with the same
 * version and a few short, whole sentences about what people will notice, each in msg()
 * (WhatsNew shows them with t(), so add their Arabic to src/i18n/ar/base.ts). A version
 * without an entry simply shows nothing.
 */

export interface Release {
  /** The version in package.json, e.g. '1.2.0'. */
  version: string
  /** Each one a short, whole sentence, in msg(). */
  highlights: string[]
}

/** Newest first. */
export const CHANGELOG: Release[] = [
  {
    version: '1.2.0',
    highlights: [
      msg('Over 140 fixes across the app, from days and times to money, reminders and sync.'),
      msg('Quick add understands more ways of writing a date or time, in English and Arabic.'),
      msg('If the vault locks while you’re writing a note, your text is there when you open it again.'),
      msg('Screens fit small phones better, and the keyboard and screen readers work more smoothly.'),
    ],
  },
  {
    version: '1.1.1',
    highlights: [
      msg('Quick add reads times and dates better: “lunch 12 to 1” now ends at 1, and “buy 2 m of cable” no longer gets a date.'),
      msg('Spending is counted more accurately, and more kinds of bank statement import correctly.'),
      msg('Cancelled events from calendar links no longer show, and late events keep their end time.'),
      msg('Reminders follow you when you change time zone, and stay with your account on a shared device.'),
    ],
  },
  {
    version: '1.1.0',
    highlights: [
      msg('AI now runs on your own Claude account. Add your Claude API key in Settings → Connections → AI to use Ask, Brain dump, Snap and the rest.'),
      msg('Your key is checked with Anthropic, kept encrypted and used only for your own requests. You pay Anthropic for what you use; there are no daily limits.'),
    ],
  },
  {
    version: '1.0.0',
    highlights: [
      msg('Now in Arabic, right to left, with Arabic dates and your choice of digits. Pick a language in Settings → Appearance.'),
      msg('Choose which day your week starts on, in Settings → Appearance.'),
      msg('AI answers in your language.'),
      msg('Your morning brief can arrive as a notification at a time you choose, in the AI settings.'),
      msg('Delete your account and everything kept with it, from Settings → Sync & account.'),
      msg('Help fix problems by turning on crash reports in Settings → Privacy & data. They never include your data.'),
    ],
  },
  {
    version: '0.10.0',
    highlights: [
      msg('Every tab now fits on your phone. Pages with lots of tabs get a More button instead of hiding them off the edge.'),
      msg('Tiles open the most useful tab: Health opens Today, and School opens your timetable or upcoming exams.'),
      msg('Ask, Brain dump and Snap sit together under a labelled AI button.'),
      msg('New in School: an Applications tracker for universities, jobs and scholarships, with deadline reminders.'),
      msg('Helpful tips show where a section is still empty, and an Explore checklist helps new people find their way.'),
      msg('Undo now works when you delete a habit or discard a workout.'),
      msg('Settings are sorted into short pages, with every reminder under Notifications.'),
    ],
  },
  {
    version: '0.9.1',
    highlights: [
      msg('Settings are sorted into short pages: You, Appearance, Notifications, Sync & account, Connections, Privacy & data and About.'),
      msg('Every reminder and alert is now under Notifications, in one place.'),
      msg('Hub opens faster: each section loads the first time you open it, and still works offline.'),
      msg('Grey text is easier to read, and small buttons and switches are easier to tap.'),
      msg('Send feedback or report a problem from Settings → About.'),
    ],
  },
]

/** -1, 0 or 1, comparing dotted version numbers ('0.10.0' is newer than '0.9.1'). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d < 0 ? -1 : 1
  }
  return 0
}

/** At most this many releases at once, for someone who skipped a few updates. */
const MAX_RELEASES = 3

/**
 * What to show when Hub starts, newest first: the releases after `seen` (the version
 * this device last ran) up to `current`. On a device that has never noted a version,
 * someone who already uses Hub (`existing`) sees the latest release up to `current`;
 * a brand-new install sees nothing.
 */
export function releasesToShow(seen: string | null, current: string, existing: boolean, log: Release[] = CHANGELOG): Release[] {
  const upToNow = log.filter((r) => compareVersions(r.version, current) <= 0).sort((a, b) => compareVersions(b.version, a.version))
  if (seen === null) return existing ? upToNow.slice(0, 1) : []
  return upToNow.filter((r) => compareVersions(r.version, seen) > 0).slice(0, MAX_RELEASES)
}
