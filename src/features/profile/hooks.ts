import { useMemo } from 'react'
import type { Route } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { enabledFeatures, enabledSections, isSectionOn, type HubFeatures, type SectionRoute } from './sections'

export interface SectionState {
  /** Sections that are on. Until the profile has loaded, only the ones that are always on. */
  enabled: ReadonlySet<SectionRoute>
  /** The profile has loaded: wait for this before hiding or showing a section that can be turned off. */
  loaded: boolean
}

/**
 * Sections that are on (Faith and School can be turned off in Settings → What's in Hub),
 * and whether that's known yet. Wait for `loaded` before deciding a section is off, so
 * nothing appears and then vanishes (or the other way round) while the profile loads.
 */
export function useSectionState(): SectionState {
  const [p, , loaded] = useProfile()
  const { faith, student } = p
  const enabled = useMemo(() => enabledSections({ faith, student }), [faith, student])
  return { enabled, loaded }
}

/** Sections that are on (see useSectionState for waiting until that's known). */
export function useEnabledSections(): ReadonlySet<SectionRoute> {
  return useSectionState().enabled
}

/** Whether one section is on (false until the profile has loaded, for those that can be turned off). */
export function useSectionOn(route: Route): boolean {
  const [p] = useProfile()
  return isSectionOn(p, route)
}

/** Faith, School, Whoop, Apple Health, the music app and London extras, from the profile. */
export function useFeatures(): HubFeatures {
  const [p] = useProfile()
  return enabledFeatures(p)
}
