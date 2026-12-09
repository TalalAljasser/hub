import { describe, expect, it } from 'vitest'
import type { Reminder } from './reminders'
import { addReminderSource, extraReminders } from './reminderSources'

const at = (title: string): Reminder => ({ at: Date.UTC(2026, 11, 10, 9), title, body: '', url: '#/', tag: title })

describe('extraReminders', () => {
  it('keeps shared and per-device reminders apart, and skips a source that fails', async () => {
    addReminderSource({ name: 'test-shared', tables: [], build: async () => [at('shared')] })
    addReminderSource({ name: 'test-device', tables: [], perDevice: true, build: async () => [at('device')] })
    addReminderSource({
      name: 'test-broken',
      tables: [],
      build: async () => {
        throw new Error('no data')
      },
    })
    const now = new Date(Date.UTC(2026, 11, 10))
    expect((await extraReminders(now, 14)).map((r) => r.title)).toEqual(['shared'])
    expect((await extraReminders(now, 14, true)).map((r) => r.title)).toEqual(['device'])
  })
})
