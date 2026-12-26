import { Languages } from 'lucide-react'
import { useState } from 'react'
import { Card, Segmented } from '../../components/ui'
import { APP_NAME } from '../../config'
import { arabicDigits, LANG, langSetting, LOCALE, setArabicDigits, setLangSetting, t, type LangSetting } from '../../i18n'
import { setWeekStartSetting, weekStartFor, weekStartSetting, type WeekDay } from '../../lib/dates'

type WeekChoice = 'auto' | '0' | '1' | '6'

/** Settings → Appearance: the app's language, digits and the first day of the week (this device). */
export function LanguageCard() {
  const [week, setWeek] = useState<WeekChoice>(() => {
    const v = weekStartSetting()
    return v === 'auto' ? 'auto' : v === 0 || v === 1 || v === 6 ? (String(v) as WeekChoice) : 'auto'
  })
  const deviceWeek = weekStartFor(typeof navigator === 'undefined' ? 'en-GB' : navigator.language)
  const dayName = (d: WeekDay) => new Intl.DateTimeFormat(LOCALE, { weekday: 'long' }).format(new Date(2026, 0, 4 + d))

  return (
    <Card title={t('Language')} icon={<Languages size={16} className="text-accent-500" />}>
      <div className="space-y-4">
        <div className="space-y-1.5">
          {/* Each language names itself, so someone who can't read the current one still finds theirs. */}
          <Segmented<LangSetting>
            value={langSetting()}
            onChange={(v) => v !== langSetting() && setLangSetting(v)}
            options={[
              { value: 'auto', label: t('Automatic') },
              { value: 'en', label: <span lang="en">English</span> },
              { value: 'ar', label: <span lang="ar">العربية</span> },
            ]}
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('Automatic follows your device’s language. {app} reopens in the new language.', { app: APP_NAME })}</p>
        </div>

        {LANG === 'ar' && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{t('Numbers')}</p>
            <Segmented<'latn' | 'arab'>
              value={arabicDigits() ? 'arab' : 'latn'}
              onChange={(v) => (v === 'arab') !== arabicDigits() && setArabicDigits(v === 'arab')}
              options={[
                { value: 'latn', label: '123' },
                { value: 'arab', label: '١٢٣' },
              ]}
            />
          </div>
        )}

        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t('Week starts on')}</p>
          <Segmented<WeekChoice>
            value={week}
            onChange={(v) => {
              setWeek(v)
              setWeekStartSetting(v === 'auto' ? 'auto' : (Number(v) as WeekDay))
            }}
            options={[
              { value: 'auto', label: t('Automatic') },
              { value: '6', label: dayName(6) },
              { value: '0', label: dayName(0) },
              { value: '1', label: dayName(1) },
            ]}
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('Automatic uses your region: {day}.', { day: dayName(deviceWeek) })}
          </p>
        </div>
      </div>
    </Card>
  )
}
