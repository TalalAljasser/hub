import { describe, expect, it } from 'vitest'
import { appLocale, detectLang, setCatalogueForTests, t, tn } from '.'

describe('i18n', () => {
  it('detects Arabic or English from the device languages', () => {
    expect(detectLang(['ar-SA', 'en-GB'])).toBe('ar')
    expect(detectLang(['en-US', 'ar'])).toBe('en')
    expect(detectLang(['fr-FR', 'ar-EG'])).toBe('ar')
    expect(detectLang(['de-DE'])).toBe('en')
    expect(detectLang([])).toBe('en')
  })

  it('keeps the device region for English and picks digits for Arabic', () => {
    expect(appLocale('en', 'en-GB')).toBe('en-GB')
    expect(appLocale('en', 'de-DE')).toBe('en-DE')
    expect(appLocale('ar', 'ar-SA', false)).toBe('ar-SA-u-ca-gregory-nu-latn')
    expect(appLocale('ar', 'en-GB', true)).toBe('ar-GB-u-ca-gregory-nu-arab')
  })

  it('translates, fills placeholders and falls back to English', () => {
    setCatalogueForTests({ 'Hi {name}': 'مرحبًا {name}' })
    expect(t('Hi {name}', { name: 'Sam' }, 'en')).toBe('Hi Sam')
    expect(t('Hi {name}', { name: 'سام' }, 'ar')).toBe('مرحبًا سام')
    expect(t('Not translated yet', undefined, 'ar')).toBe('Not translated yet')
  })

  it('uses all six Arabic plural forms', () => {
    setCatalogueForTests({
      '{n} tasks': { zero: 'لا مهام', one: 'مهمة واحدة', two: 'مهمتان', few: '{n} مهام', many: '{n} مهمة', other: '{n} مهمة' },
    })
    expect(tn(1, '{n} task', '{n} tasks', undefined, 'en')).toBe('1 task')
    expect(tn(4, '{n} task', '{n} tasks', undefined, 'en')).toBe('4 tasks')
    expect(tn(0, '{n} task', '{n} tasks', undefined, 'ar')).toBe('لا مهام')
    expect(tn(1, '{n} task', '{n} tasks', undefined, 'ar')).toBe('مهمة واحدة')
    expect(tn(2, '{n} task', '{n} tasks', undefined, 'ar')).toBe('مهمتان')
    expect(tn(5, '{n} task', '{n} tasks', undefined, 'ar')).toMatch(/مهام$/)
    expect(tn(11, '{n} task', '{n} tasks', undefined, 'ar')).toMatch(/مهمة$/)
  })
})
