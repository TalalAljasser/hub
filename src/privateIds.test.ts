import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud: these tests never sync.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { DATA_TABLES, SYNC_URL, db, deleteOwn, exportBackup, getOwn, importBackup, moveToPrivateIds, putOwn } from './db'
import { reviewId as aiReviewId } from './features/ai/review'
import { gcalEventId } from './features/calendar/gcalMap'
import { fastId } from './features/faith/fasting'
import { prayerLogId } from './features/faith/prayerLog'
import { quranLogId } from './features/faith/quran'
import { healthDayId } from './features/health/appleHealth'
import { waterId } from './features/health/food'
import { reviewId as hubReviewId } from './features/hub/streak'
import { journalId } from './features/life/logic'
import { importId } from './features/money/csv'
import { ignoredIds, savedIds } from './features/money/store'
import { getPref, readPref, setPref } from './lib/prefs'
import { hasOldId, mergeCopies, oldId, privateId, toPrivateRows } from './lib/privateId'
import type { PrayerLog } from './types'

afterAll(() => vi.unstubAllEnvs())

/* ---------- The id helper ---------- */

describe('privateId', () => {
  it('puts # in front once, and oldId takes it off', () => {
    expect(privateId('profile')).toBe('#profile')
    expect(privateId('#profile')).toBe('#profile')
    expect(oldId('#j-2026-12-10')).toBe('j-2026-12-10')
    expect(oldId('j-2026-12-10')).toBe('j-2026-12-10')
  })

  it('makes every id built from a name or a date private', () => {
    const ids = [
      journalId('2026-12-10'),
      prayerLogId('2026-12-10'),
      waterId('2026-12-10'),
      healthDayId('2026-12-10'),
      aiReviewId('2026-12-07'),
      hubReviewId('2026-12-07'),
      fastId('2026-12-10'),
      quranLogId('2026-12-10'),
      gcalEventId('en.uk#holiday@group.v.calendar.google.com', 'abc'),
      importId('2026-12-10', 3.5, 'Coffee', 'GBP'),
    ]
    for (const id of ids) expect(id.startsWith('#')).toBe(true)
    expect(journalId('2026-12-10')).toBe('#j-2026-12-10')
    // The two review id builders agree.
    expect(aiReviewId('2026-12-07')).toBe(hubReviewId('2026-12-07'))
  })

  it('knows which rows still have old ids', () => {
    expect(hasOldId('prefs', 'profile')).toBe(true)
    expect(hasOldId('prefs', '#profile')).toBe(false)
    expect(hasOldId('journal', 'j-2026-12-10')).toBe(true)
    expect(hasOldId('journal', '#j-2026-12-10')).toBe(false)
    expect(hasOldId('events', 'gcal-abc')).toBe(true)
    expect(hasOldId('expenses', 'imp-abc')).toBe(true)
    // Random ids (and tables without name or date ids) are left alone.
    expect(hasOldId('events', 'b1f7c0de-5a1e-4d0c-9a8e-1f2e3d4c5b6a')).toBe(false)
    expect(hasOldId('expenses', 'pay-x1y2z3')).toBe(false)
    expect(hasOldId('expenses', 'f3a9c2e1d4b5a6978877665544332211')).toBe(false)
    expect(hasOldId('tasks', 'j-2026-12-10')).toBe(false)
    expect(hasOldId('prefs', 42)).toBe(false)
  })
})

describe('mergeCopies', () => {
  it('keeps the newer copy, and what only the older one has', () => {
    const old = { id: 'j-2026-12-10', date: '2026-12-10', text: 'old words', mood: 3, updatedAt: 5 }
    const mine = { id: '#j-2026-12-10', date: '2026-12-10', text: 'new words', updatedAt: 9 }
    expect(mergeCopies(old, mine)).toEqual({ id: '#j-2026-12-10', date: '2026-12-10', text: 'new words', mood: 3, updatedAt: 9 })
    // An old copy saved later (by a device still on the old version) wins.
    expect(mergeCopies({ ...old, updatedAt: 12 }, mine).text).toBe('old words')
  })

  it('merges inside objects: a day’s prayer marks, a setting’s fields', () => {
    const old: PrayerLog = { id: 'p-2026-12-10', date: '2026-12-10', marks: { fajr: 'ontime', dhuhr: 'late' }, updatedAt: 1 }
    const mine: PrayerLog = { id: '#p-2026-12-10', date: '2026-12-10', marks: { dhuhr: 'ontime', asr: 'ontime' }, updatedAt: 2 }
    expect(mergeCopies(old, mine).marks).toEqual({ fajr: 'ontime', dhuhr: 'ontime', asr: 'ontime' })
    // Settings have no updatedAt: the private copy wins, old-only fields stay.
    const a = mergeCopies({ id: 'whoop-days', value: { days: { '2026-12-01': 60 }, note: 'x' } }, { id: '#whoop-days', value: { days: { '2026-12-02': 70 } } })
    expect(a).toEqual({ id: '#whoop-days', value: { days: { '2026-12-01': 60, '2026-12-02': 70 }, note: 'x' } })
    const b = mergeCopies({ id: 'money', value: { currency: 'SAR', categories: ['A'] } }, { id: '#money', value: { currency: 'GBP', categories: ['B'] } })
    expect(b).toEqual({ id: '#money', value: { currency: 'GBP', categories: ['B'] } })
  })

  it('joins journal texts only for entries started separately', () => {
    const day = (id: string, text: string, createdAt: number, updatedAt: number) => ({ id, date: '2026-12-10', text, createdAt, updatedAt })
    // Same entry (same createdAt), edited: newer wins.
    expect(mergeCopies(day('j-2026-12-10', 'draft', 1, 2), day('#j-2026-12-10', 'draft, finished', 1, 5)).text).toBe('draft, finished')
    // Started separately: both, earlier first; no repeat when one already has the other.
    expect(mergeCopies(day('j-2026-12-10', 'evening', 9, 9), day('#j-2026-12-10', 'morning', 1, 5)).text).toBe('morning\n\nevening')
    expect(mergeCopies(day('j-2026-12-10', 'morning and evening', 9, 9), day('#j-2026-12-10', 'morning', 1, 5)).text).toBe('morning and evening')
    // Not for other tables (a weekly review is one summary, not a diary).
    expect(mergeCopies({ ...day('rv-2026-12-07', 'one', 1, 1) }, { ...day('#rv-2026-12-07', 'two', 2, 2) }).text).toBe('two')
  })

  it('drops sync bookkeeping, so the row is the signed-in person’s', () => {
    const merged = mergeCopies({ id: 'profile', value: {}, owner: 'x', realmId: 'x', $ts: 1 }, { id: '#profile', value: {}, $ts: 2 })
    expect(merged).toEqual({ id: '#profile', value: {} })
  })
})

describe('toPrivateRows', () => {
  it('moves old ids and merges two copies of one row', () => {
    const rows = toPrivateRows('journal', [
      { id: 'j-2026-12-10', date: '2026-12-10', text: 'a', updatedAt: 1 },
      { id: '#j-2026-12-10', date: '2026-12-10', text: 'b', updatedAt: 2 },
      { id: 'j-2026-12-11', date: '2026-12-11', text: 'c', updatedAt: 1 },
    ])
    expect(rows).toEqual([
      { id: '#j-2026-12-10', date: '2026-12-10', text: 'b', updatedAt: 2 },
      { id: '#j-2026-12-11', date: '2026-12-11', text: 'c', updatedAt: 1 },
    ])
  })

  it('leaves tables with random ids as they are', () => {
    const tasks = [{ id: 'j-looks-like-a-day', title: 'x' }]
    expect(toPrivateRows('tasks', tasks)).toBe(tasks)
  })
})

/* ---------- On the device: moving rows, finding them, restoring backups ---------- */

async function clearAll() {
  await db.transaction('rw', [...DATA_TABLES.map((t) => db.table(t)), db.kv], async () => {
    for (const t of DATA_TABLES) await db.table(t).clear()
    await db.kv.clear()
  })
}

async function ids(table: string): Promise<string[]> {
  return ((await db.table(table).toCollection().primaryKeys()) as string[]).sort()
}

describe('on the device', () => {
  beforeEach(clearAll)

  it('runs without Dexie Cloud here', () => {
    expect(SYNC_URL).toBeUndefined()
  })

  describe('moveToPrivateIds', () => {
    async function seedOld() {
      await db.prefs.bulkPut([
        { id: 'profile', value: { name: 'Sam', onboarded: true } },
        { id: 'money', value: { currency: 'GBP' } },
        { id: 'vault', value: { salt: 's1' } },
      ])
      await db.journal.put({ id: 'j-2026-12-10', date: '2026-12-10', text: 'A good day', createdAt: 1, updatedAt: 1 })
      await db.prayerLogs.put({ id: 'p-2026-12-10', date: '2026-12-10', marks: { fajr: 'ontime' }, updatedAt: 1 })
      await db.water.put({ id: 'w-2026-12-10', date: '2026-12-10', ml: 1500, updatedAt: 1 })
      await db.healthDays.put({ id: 'hd-2026-12-10', date: '2026-12-10', steps: 9000, source: 'apple', updatedAt: 1 })
      await db.reviews.put({ id: 'rv-2026-12-07', week: '2026-12-07', text: 'Week', createdAt: 1, updatedAt: 1 })
      await db.fasts.put({ id: 'f-2026-12-10', date: '2026-12-10', kind: 'voluntary', updatedAt: 1 })
      await db.quranLogs.put({ id: 'q-2026-12-10', date: '2026-12-10', pages: 4, updatedAt: 1 })
      await db.events.bulkPut([
        { id: 'gcal-abc', title: 'Bank holiday', date: '2026-12-25', color: 'sky', feedId: 'gcal:holidays', createdAt: 1, updatedAt: 1 },
        { id: 'ev-random-1', title: 'Dentist', date: '2026-12-11', color: 'sky', createdAt: 1, updatedAt: 1 },
      ])
      await db.expenses.bulkPut([
        { id: 'imp-abc', amount: 3.5, currency: 'GBP', category: 'Coffee', date: '2026-12-10', source: 'import', createdAt: 1, updatedAt: 1 },
        { id: 'pay-xyz', amount: 9, currency: 'GBP', category: 'Food', date: '2026-12-10', source: 'import', createdAt: 1, updatedAt: 1 },
      ])
      await db.tasks.put({ id: 'task-1', title: 'Essay', done: 0, createdAt: 1, updatedAt: 1 } as never)
    }

    it('moves rows with old ids to private ids, keeping what’s in them', async () => {
      await seedOld()
      expect(await moveToPrivateIds()).toBe(12)
      expect(await ids('prefs')).toEqual(['#money', '#profile', '#vault'])
      expect(await ids('journal')).toEqual(['#j-2026-12-10'])
      expect(await ids('prayerLogs')).toEqual(['#p-2026-12-10'])
      expect(await ids('water')).toEqual(['#w-2026-12-10'])
      expect(await ids('healthDays')).toEqual(['#hd-2026-12-10'])
      expect(await ids('reviews')).toEqual(['#rv-2026-12-07'])
      expect(await ids('fasts')).toEqual(['#f-2026-12-10'])
      expect(await ids('quranLogs')).toEqual(['#q-2026-12-10'])
      // Only Google's events and statement rows; random ids stay.
      expect(await ids('events')).toEqual(['#gcal-abc', 'ev-random-1'])
      expect(await ids('expenses')).toEqual(['#imp-abc', 'pay-xyz'])
      expect(await ids('tasks')).toEqual(['task-1'])
      expect(await db.journal.get('#j-2026-12-10')).toEqual({ id: '#j-2026-12-10', date: '2026-12-10', text: 'A good day', createdAt: 1, updatedAt: 1 })
      expect((await db.prefs.get('#profile'))?.value).toEqual({ name: 'Sam', onboarded: true })
      // And the app finds them by the ids it builds.
      expect((await getOwn(db.water, waterId('2026-12-10')))?.ml).toBe(1500)
      expect(await getPref('money', { currency: 'SAR' })).toEqual({ currency: 'GBP' })
    })

    it('merges with a private copy already there (both present)', async () => {
      await db.journal.bulkPut([
        { id: 'j-2026-12-10', date: '2026-12-10', text: 'old', mood: 2, createdAt: 1, updatedAt: 5 },
        { id: '#j-2026-12-10', date: '2026-12-10', text: 'newer', createdAt: 1, updatedAt: 9 },
      ])
      await db.prefs.bulkPut([
        { id: 'whoop-days', value: { days: { '2026-12-01': 60 } } },
        { id: '#whoop-days', value: { days: { '2026-12-02': 70 } } },
      ])
      expect(await moveToPrivateIds()).toBe(2)
      expect(await db.journal.toArray()).toEqual([{ id: '#j-2026-12-10', date: '2026-12-10', text: 'newer', mood: 2, createdAt: 1, updatedAt: 9 }])
      expect(await db.prefs.toArray()).toEqual([{ id: '#whoop-days', value: { days: { '2026-12-01': 60, '2026-12-02': 70 } } }])
    })

    it('does nothing more when run again, and merges an old row that turns up later', async () => {
      await seedOld()
      await moveToPrivateIds()
      const before = await Promise.all(DATA_TABLES.map((t) => db.table(t).toArray()))
      expect(await moveToPrivateIds()).toBe(0)
      expect(await Promise.all(DATA_TABLES.map((t) => db.table(t).toArray()))).toEqual(before)
      // A device still on the old version, which hadn't yet heard about the move, adds 250 ml
      // to its own copy (1500 → 1750) under the old id, and that syncs here: newer wins.
      await db.water.put({ id: 'w-2026-12-10', date: '2026-12-10', ml: 1750, updatedAt: 20 })
      expect(await moveToPrivateIds()).toBe(1)
      expect(await db.water.toArray()).toEqual([{ id: '#w-2026-12-10', date: '2026-12-10', ml: 1750, updatedAt: 20 }])
    })

    it('keeps both texts when an old-version device started the same day’s journal afresh', async () => {
      await db.journal.put({ id: '#j-2026-12-10', date: '2026-12-10', text: 'Morning: a run.', mood: 4, createdAt: 100, updatedAt: 200 })
      // It couldn't see the moved entry, so it began a new one under the old id.
      await db.journal.put({ id: 'j-2026-12-10', date: '2026-12-10', text: 'Evening: dinner with Sam.', createdAt: 300, updatedAt: 300 })
      await moveToPrivateIds()
      expect(await db.journal.toArray()).toEqual([
        { id: '#j-2026-12-10', date: '2026-12-10', text: 'Morning: a run.\n\nEvening: dinner with Sam.', mood: 4, createdAt: 100, updatedAt: 300 },
      ])
      // That device edits its copy again before it hears about the move: still nothing lost.
      await db.journal.put({ id: 'j-2026-12-10', date: '2026-12-10', text: 'Evening: dinner with Sam. Late night.', createdAt: 300, updatedAt: 400 })
      await moveToPrivateIds()
      const text = (await db.journal.get('#j-2026-12-10'))?.text ?? ''
      expect(text.startsWith('Morning: a run.')).toBe(true)
      expect(text.endsWith('Evening: dinner with Sam. Late night.')).toBe(true)
    })

    it('is safe when several runs overlap', async () => {
      await seedOld()
      const runs = await Promise.all([moveToPrivateIds(), moveToPrivateIds(), moveToPrivateIds()])
      // Each row moved once, whichever run got to it.
      expect(runs.reduce((a, b) => a + b, 0)).toBe(12)
      expect(await ids('prefs')).toEqual(['#money', '#profile', '#vault'])
      expect(await ids('expenses')).toEqual(['#imp-abc', 'pay-xyz'])
    })
  })

  describe('before the move has run', () => {
    it('finds rows by their old ids, and saving one leaves a single private row', async () => {
      await db.prefs.put({ id: 'reminders', value: { morning: '07:30', eventLead: 10 } })
      expect(await getPref('reminders', { morning: '08:00', eventLead: 5, bedtime: '' })).toEqual({ morning: '07:30', eventLead: 10, bedtime: '' })
      await setPref('reminders', { bedtime: '23:00' })
      expect(await db.prefs.toArray()).toEqual([{ id: '#reminders', value: { morning: '07:30', eventLead: 10, bedtime: '23:00' } }])

      await db.journal.put({ id: 'j-2026-12-10', date: '2026-12-10', text: 'hello', createdAt: 1, updatedAt: 1 })
      const entry = await getOwn(db.journal, journalId('2026-12-10'))
      expect(entry?.id).toBe('#j-2026-12-10')
      await putOwn(db.journal, { ...entry!, text: 'hello again', updatedAt: 2 })
      expect(await db.journal.toArray()).toEqual([{ id: '#j-2026-12-10', date: '2026-12-10', text: 'hello again', createdAt: 1, updatedAt: 2 }])

      await db.fasts.put({ id: 'f-2026-12-10', date: '2026-12-10', kind: 'voluntary', updatedAt: 1 })
      await deleteOwn(db.fasts, fastId('2026-12-10'))
      expect(await db.fasts.count()).toBe(0)
      expect(await readPref('nothing-here')).toBeUndefined()
    })

    it('merges in an old copy that synced in next to the private one when saving', async () => {
      await db.prefs.bulkPut([
        { id: '#transit', value: { stops: ['A'] } },
        // Saved by a device still on the old version, not moved yet.
        { id: 'transit', value: { stops: ['A'], lines: ['victoria'] } },
      ])
      await setPref('transit', { stops: ['A', 'B'] })
      expect(await db.prefs.toArray()).toEqual([{ id: '#transit', value: { stops: ['A', 'B'], lines: ['victoria'] } }])
    })

    it('sees statement rows imported (or deleted) under their old ids', async () => {
      const id = importId('2026-12-10', 3.5, 'Coffee', 'GBP')
      const other = importId('2026-12-11', 4, 'Tea', 'GBP')
      await db.expenses.put({ id: oldId(id), amount: 3.5, currency: 'GBP', category: 'Coffee', date: '2026-12-10', source: 'import', createdAt: 1, updatedAt: 1 })
      expect([...(await savedIds([id, other]))]).toEqual([id])
      await db.prefs.put({ id: 'money-ignored', value: { ids: [oldId(other)] } })
      expect((await ignoredIds()).has(other)).toBe(true)
    })
  })

  describe('importBackup', () => {
    /** A backup as Hub 0.9 wrote it: old ids, and Dexie Cloud's bookkeeping on the rows. */
    function oldBackup(over: Record<string, unknown[]> = {}) {
      const sync = { owner: 'someone@x.com', realmId: 'someone@x.com', $ts: 123 }
      const tables: Record<string, unknown[]> = {
        tasks: [{ id: 'task-1', title: 'Essay', done: 0, createdAt: 1, ...sync }],
        prefs: [
          { id: 'profile', value: { name: 'Sam', onboarded: true }, ...sync },
          { id: 'reminders', value: { morning: '07:00' }, ...sync },
        ],
        journal: [{ id: 'j-2026-12-10', date: '2026-12-10', text: 'From the backup', createdAt: 1, updatedAt: 3, ...sync }],
        prayerLogs: [{ id: 'p-2026-12-10', date: '2026-12-10', marks: { fajr: 'ontime' }, updatedAt: 1, ...sync }],
        events: [{ id: 'gcal-abc', title: 'Bank holiday', date: '2026-12-25', createdAt: 1, ...sync }],
        expenses: [{ id: 'imp-abc', amount: 3.5, currency: 'GBP', category: 'Coffee', date: '2026-12-10', source: 'import', createdAt: 1, ...sync }],
        ...over,
      }
      return { app: 'hub', version: 2, exportedAt: '2026-12-01T00:00:00Z', tasks: tables.tasks, lists: [], events: tables.events, ideas: [], settings: [], tables }
    }

    it('brings an old backup’s rows back under private ids', async () => {
      await importBackup(oldBackup())
      expect(await ids('prefs')).toEqual(['#profile', '#reminders'])
      expect(await ids('journal')).toEqual(['#j-2026-12-10'])
      expect(await ids('prayerLogs')).toEqual(['#p-2026-12-10'])
      expect(await ids('events')).toEqual(['#gcal-abc'])
      expect(await ids('expenses')).toEqual(['#imp-abc'])
      expect(await ids('tasks')).toEqual(['task-1'])
      // The restored rows are this person's (no one else's owner or realm).
      expect(await db.prefs.get('#profile')).toEqual({ id: '#profile', value: { name: 'Sam', onboarded: true } })
      expect(await getPref('profile', { name: '' })).toEqual({ name: 'Sam', onboarded: true })
    })

    it('replaces this device’s copy of a row, whichever id it has here', async () => {
      await db.journal.put({ id: 'j-2026-12-10', date: '2026-12-10', text: 'On the device, old id', createdAt: 1, updatedAt: 9 })
      await db.prayerLogs.put({ id: '#p-2026-12-10', date: '2026-12-10', marks: { isha: 'late' }, updatedAt: 9 })
      await importBackup(oldBackup())
      expect(await db.journal.toArray()).toEqual([{ id: '#j-2026-12-10', date: '2026-12-10', text: 'From the backup', createdAt: 1, updatedAt: 3 }])
      expect(await db.prayerLogs.toArray()).toEqual([{ id: '#p-2026-12-10', date: '2026-12-10', marks: { fajr: 'ontime' }, updatedAt: 1 }])
    })

    it('makes one row when a backup has both ids for it', async () => {
      await importBackup(
        oldBackup({
          journal: [
            { id: 'j-2026-12-10', date: '2026-12-10', text: 'older', createdAt: 1, updatedAt: 1 },
            { id: '#j-2026-12-10', date: '2026-12-10', text: 'newer', createdAt: 1, updatedAt: 2 },
          ],
        }),
      )
      expect(await db.journal.toArray()).toEqual([{ id: '#j-2026-12-10', date: '2026-12-10', text: 'newer', createdAt: 1, updatedAt: 2 }])
    })

    it('still leaves a different vault alone when the header has its old id', async () => {
      await db.prefs.put({ id: 'vault', value: { salt: 'here', iterations: 1, check: {} } })
      await db.vault.put({ id: 'v-here', kind: 'note', mime: 'text/plain', size: 1, createdAt: 1, updatedAt: 1 } as never)
      const backup = oldBackup({
        prefs: [{ id: 'vault', value: { salt: 'backup', iterations: 1, check: {} } }],
        vault: [{ id: 'v-backup', kind: 'note', mime: 'text/plain', size: 1, createdAt: 1, updatedAt: 1 }],
      })
      expect(await importBackup(backup)).toEqual({ vaultSkipped: 1 })
      expect(await ids('vault')).toEqual(['v-here'])
      expect((await getOwn(db.prefs, 'vault'))?.value).toEqual({ salt: 'here', iterations: 1, check: {} })
    })

    it('round-trips a new backup', async () => {
      await importBackup(oldBackup())
      const backup = await exportBackup()
      await clearAll()
      await importBackup(JSON.parse(JSON.stringify(backup)))
      expect(await ids('prefs')).toEqual(['#profile', '#reminders'])
      expect(await ids('journal')).toEqual(['#j-2026-12-10'])
    })
  })
})
