import type { Catalogue } from '..'
import { AI_AR } from './ai'
import { BASE_AR } from './base'
import { CORE_AR } from './core'
import { FAITH_AR } from './faith'
import { HEALTH_AR } from './health'
import { HUB_AR } from './hub'
import { LIFE_AR } from './life'
import { MONEY_AR } from './money'
import { SCHOOL_AR } from './school'
import { SERVER_AR } from './server'

/*
 * The Arabic catalogue: one file per part of the app, merged here. The English text is
 * the key. A plural (from tn) gives the forms Arabic needs:
 *   '{n} tasks': { zero: 'لا مهام', one: 'مهمة واحدة', two: 'مهمتان', few: '{n} مهام', many: '{n} مهمة', other: '{n} مهمة' }
 * When two files translate the same English, the later one here wins, so keep them the same.
 */
export const AR: Catalogue = {
  ...CORE_AR,
  ...BASE_AR,
  ...HUB_AR,
  ...FAITH_AR,
  ...HEALTH_AR,
  ...LIFE_AR,
  ...MONEY_AR,
  ...SCHOOL_AR,
  ...AI_AR,
  ...SERVER_AR,
}
