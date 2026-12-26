import type Dexie from 'dexie'
import type {} from 'dexie-cloud-addon'

/** An observable that has one value and never changes (the shape Dexie's useObservable reads). */
const still = <T>(value: T) => ({
  value,
  getValue: () => value,
  hasValue: () => true,
  subscribe(next?: ((v: T) => unknown) | { next?: (v: T) => unknown }) {
    if (typeof next === 'function') next(value)
    else next?.next?.(value)
    return { unsubscribe() {} }
  },
})

const silent = { subscribe: () => ({ unsubscribe() {} }) }

/**
 * Stands in for Dexie Cloud when the app is built without a sync address: nobody is ever
 * signed in and nothing syncs. Without it `db.cloud` is undefined, and every screen that
 * asks who's signed in would crash.
 */
export function noCloud(): Dexie['cloud'] {
  const refuse = () => Promise.reject(new Error('This copy of the app has no sync service.'))
  return {
    currentUser: still({ userId: 'unauthorized', isLoggedIn: false }),
    syncState: still({ phase: 'initial', status: 'not-started' }),
    events: { syncComplete: silent },
    login: refuse,
    logout: () => Promise.resolve(),
    sync: () => Promise.resolve(),
  } as unknown as Dexie['cloud']
}
