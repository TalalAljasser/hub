import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db, getOwn } from '../../db'
import type { Profile } from '../../lib/profile'
import { adoptExistingInstall } from '../profile/existingDb'
import { applyHomeIfUnset } from '../profile/location'
import type { ThemeProps } from '../profile/ThemePicker'
import { Onboarding } from './Onboarding'

/**
 * Mount once in App (next to <Toaster />). Shows first-run setup to someone new;
 * an install from before profiles is recognised, filled in and never sees it. Also
 * points a new device at your home city so prayer times and weather work at once.
 */
export function OnboardingGate(props: ThemeProps) {
  // undefined while loading, null when there's no profile yet.
  const row = useLiveQuery(() => getOwn(db.prefs, 'profile').then((r) => r ?? null), [])
  const [adopted, setAdopted] = useState<boolean>()
  const saved = (row?.value ?? undefined) as Partial<Profile> | undefined
  const flag = saved?.onboarded
  const onboarded = flag === true
  // Setup writes `onboarded: false` as soon as it saves anything, so a row without the
  // flag was made by something else (or an older version): check it like no row at all.
  const needsCheck = row === null || (!!row && flag === undefined)

  useEffect(() => {
    if (!needsCheck) return
    let live = true
    adoptExistingInstall()
      .then((r) => live && setAdopted(r))
      .catch((e: unknown) => {
        console.warn('Setup check:', e)
        if (live) setAdopted(false)
      })
    return () => {
      live = false
    }
  }, [needsCheck])

  const { city = '', country = '', lat, lng } = saved ?? {}
  useEffect(() => {
    if (!onboarded) return
    void applyHomeIfUnset({ city, country, lat, lng }).catch(() => {})
  }, [onboarded, city, country, lat, lng])

  const show = flag === false || (needsCheck && adopted === false)
  if (!show) return null
  return <Onboarding {...props} saved={saved} />
}
