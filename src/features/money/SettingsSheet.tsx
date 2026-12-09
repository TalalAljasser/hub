import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Button, Field, IconButton, Sheet } from '../../components/ui'
import { t } from '../../i18n'
import type { MoneyPrefs } from '../../lib/prefs'
import { useProfile } from '../../lib/profile'
import { categoryLabel, findCategory } from './categories'
import { currencyOptions } from './format'
import { CategoryIcon } from './ui'

/** Main currency and the category list (synced to every device). */
export function SettingsSheet({
  open,
  prefs,
  update,
  onClose,
}: {
  open: boolean
  prefs: MoneyPrefs
  update: (patch: Partial<MoneyPrefs>) => Promise<void>
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [profile, setProfile] = useProfile()
  const second = profile.secondCurrency?.toUpperCase() ?? ''
  const clean = name.trim().replace(/\s+/g, ' ')
  const exists = !!clean && !!findCategory(clean, prefs.categories)

  async function add() {
    if (!clean || exists) return
    await update({ categories: [...prefs.categories, clean] })
    setName('')
  }

  async function remove(c: string) {
    const { [c]: _gone, ...budgets } = prefs.budgets
    await update({ categories: prefs.categories.filter((x) => x !== c), budgets })
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('Money settings')}
      footer={
        <>
          <span />
          <Button variant="primary" onClick={onClose}>
            {t('Done')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field
          label={t('Main currency')}
          hint={t('Totals and budgets use this. Anything saved in another currency is kept in it and shown separately.')}
        >
          <select className="field" value={prefs.currency} onChange={(e) => void update({ currency: e.target.value })}>
            {currencyOptions(prefs.currency).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={t('Second currency')}
          hint={t('Shows totals in it too (at today’s rate, saved for offline), and lets you type amounts in it: they’re converted to your main currency.')}
        >
          <select className="field" value={second} onChange={(e) => void setProfile({ secondCurrency: e.target.value })}>
            <option value="">{t('None')}</option>
            {currencyOptions(second || undefined)
              .filter((c) => c !== prefs.currency)
              .map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
          </select>
        </Field>

        <div>
          <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t('Categories')}</p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
            {prefs.categories.map((c) => (
              <li key={c} className="flex items-center gap-3 py-1 ps-3 pe-1">
                <CategoryIcon category={c} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm">{categoryLabel(c)}</span>
                <IconButton label={t('Remove {name}', { name: categoryLabel(c) })} onClick={() => void remove(c)} disabled={prefs.categories.length <= 1}>
                  <X size={16} />
                </IconButton>
              </li>
            ))}
          </ul>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void add()
            }}
          >
            <input
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('New category, e.g. Car')}
              aria-label={t('New category')}
              maxLength={30}
            />
            <Button type="submit" disabled={!clean || exists}>
              <Plus size={16} /> {t('Add')}
            </Button>
          </form>
          <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
            {exists
              ? t('You already have {name}.', { name: clean })
              : t('Removing a category keeps past expenses as they are. Typing a category’s name in quick add files it there.')}
          </p>
        </div>
      </div>
    </Sheet>
  )
}
