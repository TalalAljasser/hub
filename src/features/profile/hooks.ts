import { useMemo } from 'react'
import type { Route } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { enabledFeatures, enabledSections, isSectionOn, type HubFeatures, type SectionRoute } from './sections'

/** Sections that are on (Faith and School can be turned off in Settings → What's in Hub). */
export function useEnabledSections(): ReadonlySet<SectionRoute> {
  const [p] = useProfile()
  const { faith, student } = p
  return useMemo(() => enabledSections({ faith, student }), [faith, student])
}

/** Whether one section is on. */
export function useSectionOn(route: Route): boolean {
  const [p] = useProfile()
  return isSectionOn(p, route)
}

/** Faith, School, Whoop, Apple Health, the music app and London extras, from the profile. */
export function useFeatures(): HubFeatures {
  const [p] = useProfile()
  return enabledFeatures(p)
}
